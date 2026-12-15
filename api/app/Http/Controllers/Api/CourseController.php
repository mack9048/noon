<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Assessment;
use App\Models\AssessmentResult;
use App\Models\Course;
use App\Models\CourseFolder;
use App\Models\CourseItem;
use App\Models\SchoolClass;
use App\Models\Tenant;
use App\Support\LiveKit;
use App\Support\LiveSchedule;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Noon Courses for all roles:
 *  - students/guests: list, detail, enrol
 *  - teachers: add content to courses they teach
 *  - institute admin: switch courses on/off for the institution
 *  - super admin: full CRUD (see super* methods)
 */
class CourseController extends Controller
{
    private const WITH = ['items', 'teacher', 'students', 'lessons', 'liveSlots', 'board', 'schoolClass'];

    /** Public catalogue for the sign-up page: published courses open to everyone (no institution-only ones). */
    public function catalog()
    {
        return Course::where('status', 'published')->where('visibility', 'all')->with(self::WITH)->latest()->get()
            ->map(fn (Course $c) => $c->toApp(null));
    }

    public function index(Request $request)
    {
        $user = $request->user();
        $scope = $request->query('scope', 'all');

        $q = Course::visibleTo($user)->with(self::WITH)->latest();
        if ($scope === 'mine') {
            $q->whereHas('students', fn ($s) => $s->where('users.id', $user->id));
        }
        if ($scope === 'explore') {
            $q->whereDoesntHave('students', fn ($s) => $s->where('users.id', $user->id));
        }

        $courses = $q->get();
        if ($user->hasRole('admin')) {
            $enabled = $user->tenant?->courses()->wherePivot('enabled', true)->pluck('courses.id')->all() ?? [];

            return $courses->map(fn (Course $c) => $c->toApp($user) + ['enabled' => in_array($c->id, $enabled, true)]);
        }

        return $courses->map(fn (Course $c) => $c->toApp($user));
    }

    public function show(Request $request, Course $course)
    {
        $user = $request->user();
        // Drafts: super admin and the course's own teacher. Published courses: admins
        // (to decide whether to switch them on) and anyone the course is visible to.
        $canSee = $user->hasRole('super')
            || $course->teacher_id === $user->id
            || ($user->hasRole('admin') && $course->status === 'published')
            || Course::visibleTo($user)->whereKey($course->id)->exists();
        abort_unless($canSee, 404);
        $course->load([...self::WITH, 'lessons.items', 'subjects']);
        $done = $user->id ? DB::table('course_item_user')->where('user_id', $user->id)->pluck('course_item_id')->all() : [];
        $access = $course->access($user);
        $open = fn ($lessonId) => $access['unlocked'] === null || in_array($lessonId, $access['unlocked'], true);
        // Locked lessons (after the free trial) show their titles but not their files.
        $item = fn (CourseItem $i) => $open($i->course_lesson_id) || ! $i->course_lesson_id
            ? CourseBuilderController::itemData($i, $done)
            : ['url' => null, 'body' => null] + CourseBuilderController::itemData($i, $done);
        // Content in the order students follow it: older loose items first, then lesson by lesson.
        $flat = $course->items->whereNull('course_lesson_id')->values()
            ->concat($course->lessons->flatMap(fn ($l) => $l->items));

        // Tests linked to a lesson (for this learner): done once the teacher has entered the mark.
        $tests = Assessment::where('course_id', $course->id)->whereNotNull('course_lesson_id')
            ->when($user->tenant_id, fn ($q) => $q->where(fn ($w) => $w->whereNull('tenant_id')->orWhere('tenant_id', $user->tenant_id)), fn ($q) => $q->whereNull('tenant_id'))
            ->get(['id', 'course_lesson_id', 'title']);
        $marked = $tests->isEmpty() ? [] : AssessmentResult::whereIn('assessment_id', $tests->pluck('id'))->where('student_id', $user->id)->pluck('assessment_id')->all();
        $testsOf = fn ($lessonId) => $tests->where('course_lesson_id', $lessonId)->map(fn ($a) => ['id' => $a->id, 'title' => $a->title, 'done' => in_array($a->id, $marked, true)])->values();
        $lessonRows = fn () => $course->lessons->map(fn ($l) => [
            'id' => $l->id, 'subject_id' => $l->course_subject_id, 'title' => $l->title, 'description' => $l->description,
            'duration' => $l->duration, 'free_preview' => $l->free_preview, 'resources' => (bool) $l->resources, 'locked' => ! $open($l->id), 'items' => $l->items->map($item)->values(),
            'tests' => $testsOf($l->id),
        ]);
        if ($course->isLive()) {
            // Live courses can also have lessons (textbook, worksheet, videos, activities) used in class and after it.
            $pivot = $course->students->firstWhere('id', $user->id)?->pivot;
            $live = $access['trial_over'] && ! $access['paid'];

            return $course->toApp($user) + ['items' => $live ? [] : $flat->map($item)->values(), 'lessons' => $live ? [] : $lessonRows(), 'subjects' => [], 'live' => $this->liveInfo($course, $user),
                'access' => ['paid' => $access['paid'], 'trial_over' => $access['trial_over'], 'trial_days' => (int) ($course->trial_days ?? 7),
                    'trial_ends_at' => $pivot?->trial_ends_at ? Carbon::parse($pivot->trial_ends_at)->toIso8601String() : null]];
        }

        return $course->toApp($user) + [
            'items' => $flat->map($item)->values(),
            'subjects' => $course->subjects->map(fn ($s) => $s->toApp()),
            'lessons' => $lessonRows(),
            'access' => ['paid' => $access['paid'], 'trial_over' => $access['trial_over'], 'trial_lessons' => (int) ($course->trial_lessons ?? 2)],
        ];
    }

    /**
     * "Continue learning": the course the student worked on last and the next lesson after the
     * last one they completed (lesson order as the course player shows it). Null when not enrolled.
     */
    public function continue(Request $request)
    {
        $user = $request->user();
        $courses = $user->courses()->whereIn('courses.id', Course::visibleTo($user)->select('courses.id'))
            ->when($request->integer('course'), fn ($q, $id) => $q->where('courses.id', $id))->get();
        if ($courses->isEmpty()) {
            return response()->json(null);
        }
        $last = DB::table('course_item_user')->join('course_items', 'course_items.id', '=', 'course_item_user.course_item_id')
            ->where('course_item_user.user_id', $user->id)->whereIn('course_items.course_id', $courses->pluck('id'))
            ->orderByDesc('course_item_user.completed_at')->orderByDesc('course_items.id')->first(['course_items.id', 'course_items.course_id']);
        // No lesson done yet: the course joined most recently.
        $course = $last ? $courses->firstWhere('id', $last->course_id) : $courses->sortByDesc(fn ($c) => $c->pivot->created_at)->first();
        $course->load([...self::WITH, 'lessons.items', 'subjects']);
        if ($course->isLive()) {
            // A live course: the next live class instead of a lesson.
            $next = LiveSchedule::upcoming($course, 1)[0] ?? null;

            return ['course' => $course->toApp($user), 'lesson' => null, 'item' => null, 'done' => 0, 'total' => 0, 'lessons' => 0, 'finished' => false,
                'live' => $next ? collect($next)->except('start')->all() : null,
                'attended' => DB::table('course_live_attendance')->where('course_id', $course->id)->where('user_id', $user->id)->count()];
        }
        $done = DB::table('course_item_user')->where('user_id', $user->id)->pluck('course_item_id')->flip();

        // Player order: lessons outside a subject first, then subject by subject.
        $subjectPos = $course->subjects->pluck('id')->flip();
        $lessons = $course->lessons->sortBy(fn ($l) => [$l->course_subject_id && $subjectPos->has($l->course_subject_id) ? 1 + $subjectPos[$l->course_subject_id] : 0, $l->position, $l->id])->values();
        $flat = $lessons->flatMap(fn ($l) => $l->items->map(fn ($i) => [$l, $i]))->values();
        $total = $flat->count();
        $doneCount = $flat->filter(fn ($p) => $done->has($p[1]->id))->count();
        $after = $last ? $flat->search(fn ($p) => $p[1]->id === $last->id) : false;
        $next = ($after !== false ? $flat->slice($after + 1)->first(fn ($p) => ! $done->has($p[1]->id)) : null)
            ?? $flat->first(fn ($p) => ! $done->has($p[1]->id));
        [$lesson, $item] = $next ?? [$lessons->first(), null];

        return [
            'course' => $course->toApp($user),
            'lesson' => $lesson ? ['id' => $lesson->id, 'title' => $lesson->title, 'number' => $lessons->search(fn ($l) => $l->id === $lesson->id) + 1, 'duration' => $lesson->duration] : null,
            'item' => $item ? ['id' => $item->id, 'title' => $item->title, 'kind' => $item->kind] : null,
            'done' => $doneCount,
            'total' => $total,
            'lessons' => $lessons->count(),
            'finished' => $total > 0 && $doneCount === $total,
        ];
    }

    /** A live course's timetable, coming classes and how many the user attended (never the meeting link). */
    private function liveInfo(Course $course, $user): array
    {
        return [
            'timezone' => $course->live_timezone, 'summary' => LiveSchedule::summary($course),
            'slots' => $course->liveSlots->map(fn ($s) => $s->toApp())->values(),
            'classes' => $course->liveClasses->map(fn ($c) => $c->toApp())->values(),
            'upcoming' => LiveSchedule::forApp(LiveSchedule::upcoming($course, 10)),
            'attended' => $user?->id ? DB::table('course_live_attendance')->where('course_id', $course->id)->where('user_id', $user->id)->count() : 0,
            'provider' => $this->provider($course),
            'has_link' => $this->provider($course) === 'livekit' || (bool) $course->meet_url,
            'open_before_min' => LiveSchedule::OPEN_BEFORE,
        ];
    }

    /** Noon Live (LiveKit) when chosen for the course and set up on the server; else the Google Meet link. */
    private function provider(Course $course): string
    {
        return ($course->live_provider ?? 'meet') === 'livekit' && LiveKit::configured() ? 'livekit' : 'meet';
    }

    /** Teachers who run the class: super admin, the course teacher, and admins of an institution that owns the course. */
    private function isHost($user, Course $course): bool
    {
        return $user->hasRole('super') || ($course->teacher_id && $course->teacher_id === $user->id)
            || ($user->hasRole('admin') && $course->tenant_id && $course->tenant_id === $user->tenant_id);
    }

    /**
     * Join the live class that is on now and mark attendance.
     * Google Meet: gives the meeting link. Noon Live: gives a short-lived pass for the class room.
     */
    public function liveJoin(Request $request, Course $course)
    {
        $user = $request->user();
        abort_unless($course->isLive(), 404);
        $staff = $this->isHost($user, $course);
        $enrolled = $user->courses()->whereKey($course->id)->exists() && Course::visibleTo($user)->whereKey($course->id)->exists();
        abort_unless($staff || $enrolled, 403, 'Join the course first.');
        $provider = $this->provider($course);
        abort_unless($provider === 'livekit' || $course->meet_url, 422, 'The class link is not ready yet. Please check back soon.');
        if (! $staff && $course->access($user)['trial_over']) {
            abort(422, 'Your free trial has ended. Please ask your institution or Noon Learn to continue the classes.');
        }
        $course->load('liveSlots');
        $now = LiveSchedule::current($course);
        if (! $now && ! $staff) {
            $next = LiveSchedule::upcoming($course, 1)[0] ?? null;
            abort(422, $next ? 'The next class starts '.$next['start']->setTimezone($course->live_timezone)->format('D j M, g:i A').'. You can join '.LiveSchedule::OPEN_BEFORE.' minutes before.' : 'No class is planned right now.');
        }
        if ($now && $enrolled && ! $staff) {
            DB::table('course_live_attendance')->insertOrIgnore(['course_id' => $course->id, 'user_id' => $user->id, 'session_at' => $now['start']->format('Y-m-d H:i:s'), 'joined_at' => now()]);
        }
        if ($provider === 'meet') {
            return ['provider' => 'meet', 'url' => $course->meet_url];
        }

        return [
            'provider' => 'livekit', 'url' => LiveKit::url(), 'room' => LiveKit::room($course), 'host' => $staff,
            'token' => LiveKit::token(LiveKit::room($course), 'u'.$user->id, $user->name, $staff, ['role' => $user->role]),
            'course' => ['id' => $course->id, 'title' => $course->title],
        ];
    }

    /** Noon Live, teachers only: mute a child's microphone, remove someone, or end the class for everyone. */
    public function liveModerate(Request $request, Course $course)
    {
        abort_unless($course->isLive() && $this->provider($course) === 'livekit', 404);
        abort_unless($this->isHost($request->user(), $course), 403);
        $data = $request->validate(['action' => ['required', 'in:mute,remove,end'], 'identity' => ['required_unless:action,end', 'string', 'max:40']]);
        $room = LiveKit::room($course);
        match ($data['action']) {
            'mute' => LiveKit::muteMic($room, $data['identity']),
            'remove' => LiveKit::call('RemoveParticipant', ['room' => $room, 'identity' => $data['identity']], $room),
            'end' => LiveKit::call('DeleteRoom', ['room' => $room], $room),
        };

        return ['ok' => true];
    }

    public function enroll(Request $request, Course $course)
    {
        $user = $request->user();
        abort_unless(Course::visibleTo($user)->whereKey($course->id)->exists(), 404);
        $user->courses()->syncWithoutDetaching([$course->id => ['trial_ends_at' => $course->is_free ? null : now()->addDays(max(0, (int) ($course->trial_days ?? 7)))]]);

        return $course->load(self::WITH)->toApp($user);
    }

    public function complete(Request $request, CourseItem $item)
    {
        $user = $request->user();
        $enrolled = $user->courses()->whereKey($item->course_id)->exists()
            && Course::visibleTo($user)->whereKey($item->course_id)->exists();
        abort_unless($enrolled, 404);
        DB::table('course_item_user')->insertOrIgnore(['course_item_id' => $item->id, 'user_id' => $request->user()->id]);
        $course = $item->course()->withCount('items')->first();
        $done = DB::table('course_item_user')->where('user_id', $request->user()->id)
            ->whereIn('course_item_id', $course->items()->pluck('id'))->count();
        $request->user()->courses()->updateExistingPivot($course->id, ['progress' => (int) round($done / max(1, $course->items_count) * 100)]);

        return response()->noContent();
    }

    /* ---------- Teacher ---------- */

    public function teacherAddItem(Request $request, Course $course)
    {
        $user = $request->user();
        $teaches = $course->teacher_id === $user->id
            || $course->tenants()->where('tenants.id', $user->tenant_id)->wherePivot('teacher_id', $user->id)->exists();
        abort_unless($teaches, 403, 'You do not teach this course.');

        return $this->storeItem($request, $course);
    }

    /* ---------- Institute admin ---------- */

    public function adminToggle(Request $request, Course $course)
    {
        $tenant = $request->user()->tenant;
        $data = $request->validate([
            'enabled' => ['required', 'boolean'],
            // Only a teacher of this institution can be put on the course.
            'teacher_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('tenant_id', $tenant?->id)->where('role', 'teacher')],
            'class_ids' => ['nullable', 'array', 'max:50'],
            'class_ids.*' => ['integer'],
        ]);
        abort_unless($tenant && $course->status === 'published', 422);
        // A course kept for chosen institutions can only be switched on by those institutions (or its owner).
        abort_unless($course->visibility === 'all' || $course->tenant_id === $tenant->id
            || $course->tenants()->where('tenants.id', $tenant->id)->exists(), 404);
        $tenant->courses()->syncWithoutDetaching([$course->id => [
            'enabled' => $data['enabled'],
            'teacher_id' => $data['teacher_id'] ?? null,
            'class_ids' => isset($data['class_ids']) ? json_encode($data['class_ids']) : null,
        ]]);

        return ['id' => $course->id, 'enabled' => $data['enabled']];
    }

    /* ---------- Super admin CRUD ---------- */

    public function superIndex(Request $request)
    {
        // ?deleted=1: the bin.
        $q = $request->boolean('deleted') ? Course::onlyTrashed()->latest('deleted_at') : Course::latest();

        return $q->with([...self::WITH, 'madrasa'])->withCount('students')->get()->map(fn (Course $c) => $c->toApp() + [
            'institution' => $c->madrasa?->name, 'deleted_at' => $c->deleted_at?->toIso8601String(), 'folder' => $c->folder, 'students' => $c->students_count,
            'position' => (int) $c->folder_position, 'created_at' => $c->created_at?->toIso8601String(),
        ]);
    }

    /** POST /super/courses/reorder {ids: [...]} — the manual order of courses in one folder (or outside folders). */
    public function superReorder(Request $request)
    {
        $data = $request->validate(['ids' => ['required', 'array', 'max:500'], 'ids.*' => ['integer', 'distinct']]);
        foreach (array_values($data['ids']) as $i => $id) {
            Course::withTrashed()->whereKey($id)->update(['folder_position' => $i + 1]);
        }

        return ['ok' => true];
    }

    /** PUT /super/courses/{id}/folder — put a course in a folder (empty name: no folder). */
    public function superFolder(Request $request, int $id)
    {
        $course = Course::withTrashed()->findOrFail($id);
        $data = $request->validate(['folder' => ['nullable', 'string', 'max:60']]);
        $name = trim(preg_replace('/\s+/', ' ', (string) ($data['folder'] ?? '')));
        $course->forceFill(['folder' => $name === '' ? null : $name])->save();

        return ['id' => $course->id, 'folder' => $course->folder];
    }

    private static function folderName(?string $v): string
    {
        return trim(preg_replace('/\s+/', ' ', (string) $v));
    }

    /** GET /super/course-folders — the pictures of folders that have one. */
    public function superFolders()
    {
        return CourseFolder::whereNotNull('thumbnail_path')->get()->map(fn (CourseFolder $f) => ['name' => $f->name, 'thumbnail_url' => $f->thumbnailUrl()]);
    }

    /** POST /super/course-folders/thumbnail — set (or remove, remove=1) a folder's picture. */
    public function superFolderThumbnail(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'thumbnail' => ['nullable', 'image', 'mimes:png,jpg,jpeg,webp', 'max:4096'], 'remove' => ['sometimes', 'boolean']]);
        $name = self::folderName($data['name']);
        abort_unless(Course::withTrashed()->where('folder', $name)->exists(), 404, 'That folder no longer exists.');
        abort_unless($request->hasFile('thumbnail') || $request->boolean('remove'), 422, 'Choose a picture.');
        $folder = CourseFolder::firstOrNew(['name' => $name]);
        $folder->thumbnail_path && Storage::disk('public')->delete($folder->thumbnail_path);
        $folder->thumbnail_path = $request->hasFile('thumbnail') ? $request->file('thumbnail')->store('course-folders', 'public') : null;
        $folder->save();

        return ['name' => $name, 'thumbnail_url' => $folder->thumbnailUrl()];
    }

    /** Make a folder (or add to one): put the chosen courses in it. Folders live on the courses, so a folder needs at least one course. */
    public function superFolderStore(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'course_ids' => ['required', 'array', 'min:1', 'max:500'], 'course_ids.*' => ['integer']]);
        $name = self::folderName($data['name']);
        abort_if($name === '', 422, 'Give the folder a name.');
        $n = Course::withTrashed()->whereIn('id', $data['course_ids'])->update(['folder' => $name]);

        return ['folder' => $name, 'courses' => $n];
    }

    /** Rename a folder (renaming to an existing folder merges the two). */
    public function superFolderRename(Request $request)
    {
        $data = $request->validate(['from' => ['required', 'string', 'max:60'], 'to' => ['required', 'string', 'max:60']]);
        $to = self::folderName($data['to']);
        abort_if($to === '', 422, 'Give the folder a name.');
        $n = Course::withTrashed()->where('folder', $data['from'])->update(['folder' => $to]);
        abort_if($n === 0, 404, 'That folder no longer exists.');
        // The picture goes with the name (unless the folder is joined into one that already has a picture).
        $pic = CourseFolder::where('name', $data['from'])->first();
        if ($pic && $data['from'] !== $to) {
            $target = CourseFolder::where('name', $to)->first();
            if ($target?->thumbnail_path) {
                $pic->thumbnail_path && Storage::disk('public')->delete($pic->thumbnail_path);
                $pic->delete();
            } else {
                $target?->delete();
                $pic->update(['name' => $to]);
            }
        }

        return ['folder' => $to, 'courses' => $n];
    }

    /**
     * Delete a folder: the folder and every course in it go to the bin together (nothing is lost).
     * Restore the folder from the bin to bring them all back as they were.
     */
    public function superFolderDestroy(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:60']]);
        $courses = Course::where('folder', $data['name'])->get();
        abort_if($courses->isEmpty(), 404, 'That folder no longer exists.');
        $courses->each->delete();

        return ['courses' => $courses->count(), 'in_bin' => true];
    }

    /** POST /super/course-folders/restore — bring a deleted folder and its courses back, as they were. */
    public function superFolderRestore(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:60']]);
        $courses = Course::onlyTrashed()->where('folder', $data['name'])->get();
        abort_if($courses->isEmpty(), 404, 'That folder is not in the bin.');
        $courses->each->restore();

        return ['folder' => $data['name'], 'courses' => $courses->count()];
    }

    /** DELETE /super/course-folders/forever — empty a folder out of the bin for good. Needs confirm=DELETE. */
    public function superFolderForceDelete(Request $request)
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:60'], 'confirm' => ['required', 'string']]);
        self::mustConfirm($data['confirm']);
        $courses = Course::onlyTrashed()->with('items')->where('folder', $data['name'])->get();
        abort_if($courses->isEmpty(), 404, 'That folder is not in the bin.');
        foreach ($courses as $course) {
            self::wipe($course);
        }
        if (! Course::withTrashed()->where('folder', $data['name'])->exists() && ($pic = CourseFolder::where('name', $data['name'])->first())) {
            $pic->thumbnail_path && Storage::disk('public')->delete($pic->thumbnail_path);
            $pic->delete();
        }

        return ['courses' => $courses->count()];
    }

    /** Deleting for good is only allowed when the person typed DELETE. */
    private static function mustConfirm(?string $typed): void
    {
        if (strtoupper(trim((string) $typed)) !== 'DELETE') {
            throw ValidationException::withMessages(['confirm' => 'Type DELETE to delete for good.']);
        }
    }

    private static function wipe(Course $course): void
    {
        foreach ($course->items as $item) {
            CourseBuilderController::deleteFiles($item);
        }
        $course->forceDelete();
    }

    /** Move a deleted course back out of the bin (it comes back as a draft). */
    public function superRestore(int $id)
    {
        $course = Course::onlyTrashed()->findOrFail($id);
        $course->restore();
        $course->update(['status' => $course->status === 'published' ? 'draft' : $course->status]);

        return $course->load(self::WITH)->toApp();
    }

    /** Delete a course from the bin for good, with its lessons and files. */
    public function superForceDelete(Request $request, int $id)
    {
        self::mustConfirm($request->input('confirm'));
        $course = Course::onlyTrashed()->with('items')->findOrFail($id);
        self::wipe($course);

        return response()->noContent();
    }

    public function superStore(Request $request)
    {
        $course = Course::create($this->validated($request));
        $this->assignTenants($request, $course);

        return $course->load(self::WITH)->toApp() + $this->audienceOf($course);
    }

    public function superUpdate(Request $request, Course $course)
    {
        $course->update($this->validated($request, partial: true));
        $this->assignTenants($request, $course);

        return $course->load(self::WITH)->toApp() + $this->audienceOf($course);
    }

    /**
     * Which institutions a course is for:
     *  - all: every institution gets it switched on, guests see it too
     *  - selected: only the chosen institutions (guests do not see it)
     *  - guests: only guests exploring the free app
     */
    private function assignTenants(Request $request, Course $course): void
    {
        if (! $request->has('audience')) {
            return;
        }
        $data = $request->validate([
            'audience' => ['required', 'in:all,selected,guests'],
            'tenant_ids' => ['required_if:audience,selected', 'array', 'max:500'],
            'tenant_ids.*' => ['integer', 'exists:tenants,id'],
        ]);
        $ids = match ($data['audience']) {
            'all' => Tenant::pluck('id')->all(),
            'selected' => array_values(array_unique($data['tenant_ids'])),
            'guests' => [],
        };
        $course->update(['visibility' => $data['audience'] === 'selected' ? 'madrasa' : 'all']);
        // Keep each institution's own teacher/class choices; add the new ones switched on.
        $keep = $course->tenants()->whereIn('tenants.id', $ids)->pluck('tenants.id')->all();
        $course->tenants()->detach(array_diff($course->tenants()->pluck('tenants.id')->all(), $ids));
        $course->tenants()->attach(array_fill_keys(array_diff($ids, $keep), ['enabled' => true]));
    }

    private function audienceOf(Course $course): array
    {
        $ids = $course->tenants()->pluck('tenants.id')->all();

        return ['tenant_ids' => $ids, 'audience' => $course->visibility === 'madrasa' ? 'selected' : ($ids ? 'all' : 'guests')];
    }

    public function superDestroy(Course $course)
    {
        $course->delete();

        return response()->noContent();
    }

    public function superAddItem(Request $request, Course $course)
    {
        return $this->storeItem($request, $course);
    }

    private function storeItem(Request $request, Course $course): CourseItem
    {
        $data = $request->validate([
            'kind' => ['required', 'in:live,video,audio,pdf,test'],
            'title' => ['required', 'string', 'max:160'],
            'meta' => ['nullable', 'string', 'max:160'],
            // Only web links: stops javascript: and other unsafe links opening in the app.
            'url' => ['nullable', 'string', 'max:500', 'url:http,https'],
            'starts_at' => ['nullable', 'date'],
            'file' => ['nullable', 'file', 'max:204800', 'mimes:pdf,mp4,mov,mp3,m4a,aac,ogg,wav,jpg,jpeg,png'],
        ]);
        if ($request->hasFile('file')) {
            $data['url'] = Storage::disk('public')->url($request->file('file')->store("courses/{$course->id}", 'public'));
        }
        unset($data['file']);

        return $course->items()->create($data + ['position' => $course->items()->max('position') + 1]);
    }

    private function validated(Request $request, bool $partial = false): array
    {
        return self::checkMadrasa($this->rules($request, $partial));
    }

    /**
     * Madrasa Support (board / syllabus / class) is retired: madrasa classes are ordinary courses in folders.
     * A course may still carry a board and class from before; a new one is kept only when all three match.
     */
    public static function checkMadrasa(array $data): array
    {
        if (empty($data['board_id']) || empty($data['syllabus']) || empty($data['class_id'])) {
            foreach (['board_id', 'syllabus', 'class_id'] as $k) {
                if (array_key_exists($k, $data)) {
                    $data[$k] = null;
                }
            }

            return $data;
        }
        $class = SchoolClass::find($data['class_id']);
        if (! $class || $class->board_id !== (int) $data['board_id'] || $class->syllabus !== $data['syllabus']) {
            throw ValidationException::withMessages(['class_id' => 'That class is not in the chosen board and syllabus.']);
        }

        return $data;
    }

    private function rules(Request $request, bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'title' => [$req, 'string', 'max:160'],
            'category' => [$req, 'string', 'max:60'],
            'level' => ['sometimes', 'string', 'max:30'],
            'cover' => ['sometimes', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'status' => ['sometimes', 'in:draft,published'],
            'description' => ['nullable', 'string', 'max:500'],
            'price' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'offer_price' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'is_free' => ['sometimes', 'boolean'],
            'price_period' => ['sometimes', 'in:once,monthly'],
            'trial_days' => ['sometimes', 'integer', 'min:0', 'max:60'],
            'free_for_subscribers' => ['sometimes', 'boolean'],
            'trial_lessons' => ['sometimes', 'integer', 'min:0', 'max:50'],
            'board_id' => ['nullable', 'integer', Rule::exists('boards', 'id')],
            'syllabus' => ['nullable', 'in:general,english'],
            'class_id' => ['nullable', 'integer', Rule::exists('school_classes', 'id')],
            'format' => ['sometimes', 'in:recorded,live'],
            'meet_url' => ['nullable', 'string', 'max:500', 'url:https'],
            'live_provider' => ['sometimes', 'in:meet,livekit'],
            'live_timezone' => ['sometimes', 'timezone'],
            'teacher_id' => ['nullable', 'integer', Rule::exists('users', 'id')->where('role', 'teacher')],
        ]);
    }
}
