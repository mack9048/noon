<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attendance;
use App\Models\Batch;
use App\Models\Board;
use App\Models\Course;
use App\Models\Fee;
use App\Models\LiveSession;
use App\Models\SchoolClass;
use App\Models\User;
use App\Rules\PersonName;
use App\Rules\PhoneNumber;
use App\Rules\StrongPassword;
use App\Services\Enrolment;
use App\Support\Passwords;
use App\Support\Phone;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/** Institution admin: the student register and single-student admission. */
class StudentController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate(['q' => ['nullable', 'string', 'max:80'], 'class_id' => ['nullable', 'integer']]);

        $rows = User::query()->with(['schoolClass.board', 'parent'])
            ->where('tenant_id', $request->user()->tenant_id)->where('role', 'student')
            ->when($data['class_id'] ?? null, fn ($q, $c) => $q->where('class_id', $c))
            ->when($data['q'] ?? null, fn ($q, $s) => $q->where(fn ($w) => $w->where('name', 'like', "%{$s}%")->orWhere('admission_no', 'like', "%{$s}%")))
            ->orderBy('name')->limit(1000)->get();
        $money = $this->money();
        $batches = $this->batchNames();

        return $rows->map(fn (User $u) => $this->row($u) + ($money[$u->id] ?? self::NO_FEES) + ['batch' => $batches[$u->id] ?? null]);
    }

    private const NO_FEES = ['fee_total' => 0.0, 'fee_paid' => 0.0, 'fee_due' => 0.0, 'fee_overdue' => 0.0, 'fee_status' => 'none'];

    /** Fee totals per student (this institution): total, paid, due, overdue and a status for the list. */
    private ?array $feeCache = null;

    private function money(): array
    {
        if ($this->feeCache !== null) {
            return $this->feeCache;
        }
        $today = now()->toDateString();
        $cache = [];
        foreach (Fee::where('status', '!=', 'waived')->get(['student_id', 'amount', 'paid_amount', 'status', 'due_date']) as $f) {
            $r = $cache[$f->student_id] ??= self::NO_FEES;
            $r['fee_total'] += (float) $f->amount;
            if ($f->status === 'paid') {
                $r['fee_paid'] += (float) ($f->paid_amount ?? $f->amount);
            } else {
                $r['fee_due'] += (float) $f->amount;
                if ($f->due_date && $f->due_date->toDateString() < $today) {
                    $r['fee_overdue'] += (float) $f->amount;
                }
            }
            $r['fee_status'] = $r['fee_overdue'] > 0 ? 'overdue' : ($r['fee_due'] > 0 ? 'due' : 'paid');
            $cache[$f->student_id] = $r;
        }

        return $this->feeCache = $cache;
    }

    /** First batch name of each student (shown as their class in the directory). */
    private function batchNames(): array
    {
        return DB::table('batch_user')->join('batches', 'batches.id', '=', 'batch_user.batch_id')
            ->where('batches.tenant_id', request()->user()->tenant_id)->orderBy('batches.name')->get(['batch_user.user_id', 'batches.name'])
            ->groupBy('user_id')->map(fn ($g) => $g->pluck('name')->implode(', '))->all();
    }

    public function show(Request $request, int $id)
    {
        $u = User::with(['schoolClass.board', 'parent'])->where('tenant_id', $request->user()->tenant_id)->where('role', 'student')->findOrFail($id);

        return $this->row($u) + [
            'email' => $u->email,
            'batch_ids' => $u->batches()->pluck('batches.id'),
            'batches' => $u->batches()->get(['batches.id', 'batches.name'])->map(fn ($b) => ['id' => $b->id, 'name' => $b->name]),
            'courses' => $u->courses()->get(['courses.id', 'courses.title'])->map(fn ($c) => ['id' => $c->id, 'title' => $c->title, 'progress' => (int) $c->pivot->progress]),
            'joined' => $u->created_at?->format('j M Y'),
            'photo_url' => $u->photo_path ? Storage::disk('public')->url($u->photo_path) : null,
            'age' => $u->age,
            // Payments tab: every fee of this student, oldest first, and the totals.
            'fees' => Fee::with('student')->where('student_id', $u->id)->orderBy('due_date')->get()->map->toApp()->values(),
            'fee_totals' => $this->money()[$u->id] ?? self::NO_FEES,
        ];
    }

    /** GET /admin/teachers/{id}: a staff profile — contact, classes and subjects, and account history. */
    public function showTeacher(Request $request, int $id)
    {
        $tid = $request->user()->tenant_id;
        $u = User::where('tenant_id', $tid)->where('role', 'teacher')->findOrFail($id);
        $batches = Batch::where('tenant_id', $tid)->withCount('students')->get()
            ->filter(fn ($b) => $b->class_teacher_id === $u->id || in_array($u->id, array_map('intval', array_values($b->subject_teachers ?? [])), true));

        return [
            'id' => $u->id, 'name' => $u->name, 'phone' => $u->phone, 'email' => $u->email, 'blocked' => (bool) $u->blocked,
            'joined' => $u->created_at?->toIso8601String(),
            'employee_no' => 'STF-'.str_pad((string) (User::where('tenant_id', $tid)->where('role', 'teacher')->where('id', '<=', $u->id)->withTrashed()->count()), 3, '0', STR_PAD_LEFT),
            'classes' => $batches->map(fn ($b) => ['id' => $b->id, 'name' => $b->name, 'students' => (int) $b->students_count, 'class_teacher' => $b->class_teacher_id === $u->id,
                'subjects' => collect($b->subject_teachers ?? [])->filter(fn ($t) => (int) $t === $u->id)->keys()->values()])->values(),
            'students' => (int) $batches->sum('students_count'),
            'live_classes' => LiveSession::where('created_by', $u->id)->count(),
            'attendance_marked' => Attendance::where('marked_by', $u->id)->select('batch_id', 'date')->distinct()->get()->count(),
            'courses' => Course::where('teacher_id', $u->id)->get(['id', 'title', 'status'])->map(fn ($c) => ['id' => $c->id, 'title' => $c->title, 'status' => $c->status])->values(),
        ];
    }

    /** Batches a teacher teaches (class teacher, or teaches a subject). Admins see every batch. */
    private function myBatches(User $u)
    {
        return Batch::where('tenant_id', $u->tenant_id)->withCount('students')->orderBy('name')->get()
            ->filter(fn ($b) => $u->role === 'admin' || $b->class_teacher_id === $u->id || in_array($u->id, array_map('intval', array_values($b->subject_teachers ?? [])), true))->values();
    }

    /** GET /staff/classes — the signed-in teacher's own classes. */
    public function myClasses(Request $request)
    {
        $u = $request->user();

        return $this->myBatches($u)->map(fn ($b) => [
            'id' => $b->id, 'name' => $b->name, 'board' => $b->board, 'class_label' => $b->class_label,
            'days' => $b->days ?? [], 'start_time' => $b->start_time, 'students' => (int) $b->students_count,
            'class_teacher' => $b->class_teacher_id === $u->id,
            'subjects' => collect($b->subject_teachers ?? [])->filter(fn ($t) => $u->role === 'admin' || (int) $t === $u->id)->keys()->values(),
        ]);
    }

    /** GET /staff/classes/{id} — one of the teacher's classes, with its students and subject teachers. */
    public function myClass(Request $request, int $id)
    {
        $u = $request->user();
        $b = $this->myBatches($u)->firstWhere('id', $id);
        abort_unless($b, 404);
        $teachers = User::where('tenant_id', $u->tenant_id)->whereIn('id', array_merge([(int) $b->class_teacher_id], array_map('intval', array_values($b->subject_teachers ?? []))))->pluck('name', 'id');

        return [
            'id' => $b->id, 'name' => $b->name, 'board' => $b->board, 'class_label' => $b->class_label, 'days' => $b->days ?? [], 'start_time' => $b->start_time,
            'class_teacher' => $b->class_teacher_id === $u->id, 'class_teacher_name' => $teachers[$b->class_teacher_id] ?? null,
            'subjects' => collect($b->subject_teachers ?? [])->map(fn ($t, $s) => ['name' => $s, 'teacher' => $teachers[(int) $t] ?? null, 'mine' => (int) $t === $u->id])->values(),
            'students' => $b->students()->orderBy('name')->get(['users.id', 'users.name', 'users.admission_no'])->map(fn ($s) => ['id' => $s->id, 'name' => $s->name, 'admission_no' => $s->admission_no])->values(),
        ];
    }

    /** POST /admin/students — admit one student by hand. */
    public function store(Request $request, Enrolment $enrolment)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:80', new PersonName],
            // Only for students joining Madrasa Support.
            'board' => ['nullable', 'string', 'max:10'],
            'syllabus' => ['nullable', 'in:general,english'],
            'cls' => ['nullable', 'required_with:board', 'string', 'max:4'],
            // Courses to enrol in straight away (ones switched on for this institution).
            'course_ids' => ['nullable', 'array', 'max:20'],
            'course_ids.*' => ['integer'],
            'admission_no' => ['nullable', 'string', 'max:40'],
            'dob' => ['nullable', 'date', 'before:today'],
            'joined_on' => ['nullable', 'date', 'before_or_equal:today'],
            'email' => ['nullable', 'email', 'max:255'],
            'parent_name' => ['nullable', 'string', 'max:80', new PersonName],
            'parent_phone' => ['nullable', 'string', 'max:30', new PhoneNumber],
            'parent_email' => ['nullable', 'email', 'max:255'],
            'password' => ['nullable', 'string', 'max:255', new StrongPassword],
            'batch_id' => ['nullable', 'integer'],
        ]);
        $r = $enrolment->admit($request->user()->tenant, $data);
        // A batch for a course also enrols the student in that course.
        $batchCourse = ! empty($data['batch_id']) ? Batch::where('tenant_id', $request->user()->tenant_id)->whereKey($data['batch_id'])->value('course_id') : null;
        foreach (array_unique(array_filter([...($data['course_ids'] ?? []), $batchCourse])) as $cid) {
            $this->enrol($request, $r['student'], (int) $cid);
        }

        return response()->json(['student' => $this->row($r['student']->load(['schoolClass.board', 'parent'])), 'credentials' => $r['credentials']], 201);
    }

    /** PUT /admin/students/{id} — the admin corrects a student's details, parent and batches. */
    public function update(Request $request, int $id, Enrolment $enrolment)
    {
        $tenantId = $request->user()->tenant_id;
        $u = User::where('tenant_id', $tenantId)->where('role', 'student')->findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'min:2', 'max:80'],
            'admission_no' => ['sometimes', 'string', 'min:1', 'max:40'],
            'email' => ['nullable', 'email', 'max:255'],
            'board' => ['nullable', 'string', 'max:10'],
            'syllabus' => ['nullable', 'in:general,english'],
            'cls' => ['nullable', 'string', 'max:4'],
            'parent_name' => ['nullable', 'string', 'max:80'],
            'parent_phone' => ['nullable', 'string', 'max:30'],
            'blocked' => ['sometimes', 'boolean'],
            'batch_ids' => ['sometimes', 'array'],
            'batch_ids.*' => ['integer'],
        ]);

        DB::transaction(function () use ($u, $data, $tenantId, $enrolment) {
            $fill = [];
            if (isset($data['name'])) {
                $fill['name'] = trim($data['name']);
            }
            if (isset($data['admission_no'])) {
                $no = trim($data['admission_no']);
                if (User::where('tenant_id', $tenantId)->where('admission_no', $no)->whereKeyNot($u->id)->exists()) {
                    throw ValidationException::withMessages(['admission_no' => ["Admission no. {$no} is already used in this institution."]]);
                }
                $fill['admission_no'] = $no;
            }
            if (array_key_exists('email', $data)) {
                $email = $data['email'] ? strtolower($data['email']) : null;
                if ($email && User::where('email', $email)->whereKeyNot($u->id)->exists()) {
                    throw ValidationException::withMessages(['email' => ['This email already has an account.']]);
                }
                $fill['email'] = $email;
            }
            if (! empty($data['board'])) {
                [$fill['board_id'], $fill['class_id']] = $enrolment->place($data['board'], $data['cls'] ?? null, $data['syllabus'] ?? $u->syllabus ?? 'general');
                $fill['syllabus'] = $data['syllabus'] ?? $u->syllabus ?? 'general';
            }
            if (array_key_exists('blocked', $data)) {
                $fill['blocked'] = (bool) $data['blocked'];
            }
            $u->forceFill($fill)->save();
            if (array_key_exists('blocked', $data) && $data['blocked']) {
                $u->tokens()->delete();
            }

            // Parent: parents use the student's login; we keep their name and number for contact and WhatsApp codes.
            if (array_key_exists('parent_name', $data) || array_key_exists('parent_phone', $data)) {
                $phone = ! empty($data['parent_phone']) ? Phone::normalize($data['parent_phone']) : null;
                if (! empty($data['parent_phone']) && ! $phone) {
                    throw ValidationException::withMessages(['parent_phone' => ['Please enter a valid phone number.']]);
                }
                $parent = $u->parent;
                $owner = $phone ? User::where('phone', $phone)->first() : null;
                if ($owner && (! $parent || $owner->id !== $parent->id)) {
                    if ($owner->tenant_id === $tenantId && $owner->role === 'parent') {
                        $parent = $owner; // a sibling's parent: link to the same parent
                    } else {
                        throw ValidationException::withMessages(['parent_phone' => ['This phone number is already used by another account.']]);
                    }
                }
                $name = trim((string) ($data['parent_name'] ?? '')) ?: ($parent?->name ?? 'Parent of '.$u->name);
                if ($parent) {
                    $parent->forceFill(['name' => $name] + (array_key_exists('parent_phone', $data) ? ['phone' => $phone] : []))->save();
                } elseif ($phone || ! empty($data['parent_name'])) {
                    $parent = User::create(['tenant_id' => $tenantId, 'name' => $name, 'role' => 'parent', 'phone' => $phone, 'password' => Passwords::generate(12)]);
                }
                if ($parent) {
                    $u->forceFill(['parent_id' => $parent->id])->save();
                }
            }

            if (array_key_exists('batch_ids', $data)) {
                $ids = Batch::where('tenant_id', $tenantId)->whereIn('id', $data['batch_ids'])->pluck('id');
                $u->batches()->sync($ids);
            }
        });

        return $this->show($request, $u->id);
    }

    /* ---------- Enrolments: Madrasa Support placement and courses ---------- */

    /** GET /admin/students/{id}/enrollments: Madrasa Support (board / syllabus / class), courses, and courses that can be added. */
    public function enrollments(Request $request, int $id)
    {
        $u = $this->student($request, $id)->load('schoolClass.board');
        $tenant = $request->user()->tenant;
        $mine = $u->courses()->get();
        $available = $tenant->courses()->wherePivot('enabled', true)->where('status', 'published')->whereNotIn('courses.id', $mine->pluck('id'))->orderBy('title')->get();
        $course = fn ($c) => ['id' => $c->id, 'title' => $c->title, 'category' => $c->category, 'format' => $c->format ?? 'recorded', 'is_free' => (bool) $c->is_free];

        return [
            'madrasa' => $u->class_id ? ['board_id' => $u->board_id, 'board' => $u->schoolClass?->board?->name, 'board_code' => $u->schoolClass?->board?->code,
                'syllabus' => $u->syllabus ?? 'general', 'syllabus_label' => Board::SYLLABI[$u->syllabus ?? 'general'], 'class_id' => $u->class_id, 'class_label' => $u->schoolClass?->label] : null,
            'courses' => $mine->map(fn ($c) => $course($c) + ['progress' => (int) $c->pivot->progress, 'paid' => (bool) $c->pivot->paid_at, 'enrolled_at' => $c->pivot->created_at?->toIso8601String()])->values(),
            'available' => $available->map($course)->values(),
        ];
    }

    /** PUT: join Madrasa Support with a board / syllabus / class, or leave it ({remove: true}). */
    public function madrasa(Request $request, int $id)
    {
        $u = $this->student($request, $id);
        if ($request->boolean('remove')) {
            $u->forceFill(['board_id' => null, 'class_id' => null, 'syllabus' => null])->save();

            return $this->enrollments($request, $id);
        }
        $data = $request->validate(['board_id' => ['required', 'integer', 'exists:boards,id'], 'syllabus' => ['required', 'in:general,english'], 'class_id' => ['required', 'integer', 'exists:school_classes,id']]);
        $class = SchoolClass::findOrFail($data['class_id']);
        abort_unless($class->board_id === (int) $data['board_id'] && $class->syllabus === $data['syllabus'], 422, 'That class is not in the chosen board and syllabus.');
        $u->forceFill(['board_id' => $data['board_id'], 'class_id' => $class->id, 'syllabus' => $data['syllabus']])->save();

        return $this->enrollments($request, $id);
    }

    public function addCourse(Request $request, int $id)
    {
        $data = $request->validate(['course_id' => ['required', 'integer']]);
        $this->enrol($request, $this->student($request, $id), $data['course_id']);

        return $this->enrollments($request, $id);
    }

    public function removeCourse(Request $request, int $id, int $courseId)
    {
        $this->student($request, $id)->courses()->detach($courseId);

        return $this->enrollments($request, $id);
    }

    /** Enrol a student in a course switched on for the institution; the institution's enrolments count as paid. */
    private function enrol(Request $request, User $u, int $courseId): void
    {
        $course = $request->user()->tenant->courses()->wherePivot('enabled', true)->where('status', 'published')->whereKey($courseId)->first();
        if (! $course) {
            throw ValidationException::withMessages(['course_id' => 'Switch this course on for your institution first (Courses).']);
        }
        $u->courses()->syncWithoutDetaching([$course->id => ['paid_at' => now(), 'enrolled_by' => $request->user()->id, 'trial_ends_at' => null]]);
        // A Madrasa Support course for one class also places the student in that class (if not placed yet).
        if ($course->class_id && ! $u->class_id) {
            $u->forceFill(['board_id' => $course->board_id, 'class_id' => $course->class_id, 'syllabus' => $course->syllabus])->save();
        }
    }

    private function student(Request $request, int $id): User
    {
        return User::where('tenant_id', $request->user()->tenant_id)->where('role', 'student')->findOrFail($id);
    }

    /** GET /admin/teachers — teachers of this institution with their batches. */
    public function teachers(Request $request)
    {
        $tid = $request->user()->tenant_id;
        $batches = Batch::where('tenant_id', $tid)->get(['id', 'name', 'class_teacher_id', 'subject_teachers']);

        return User::where('tenant_id', $tid)->where('role', 'teacher')->orderBy('name')->get()
            ->map(function (User $u) use ($batches) {
                $mine = $batches->filter(fn ($b) => $b->class_teacher_id === $u->id || in_array($u->id, array_map('intval', array_values($b->subject_teachers ?? [])), true));
                $subjects = $batches->flatMap(fn ($b) => collect($b->subject_teachers ?? [])->filter(fn ($t) => (int) $t === $u->id)->keys())->unique()->values();

                return [
                    'id' => $u->id, 'name' => $u->name, 'photo_url' => $u->photoUrl(), 'login' => $u->email ?? $u->phone, 'phone' => $u->phone, 'email' => $u->email,
                    'blocked' => (bool) $u->blocked, 'batches' => $mine->pluck('name')->values(), 'subjects' => $subjects,
                ];
            });
    }

    /** POST /admin/teachers — add a teacher and create their login. */
    public function storeTeacher(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:80', new PersonName],
            'email' => ['nullable', 'email', 'max:255', 'required_without:phone', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30', 'required_without:email', new PhoneNumber],
            'password' => ['nullable', 'string', 'max:255', new StrongPassword],
        ]);
        $phone = ! empty($data['phone']) ? Phone::normalize($data['phone']) : null;
        if (! empty($data['phone']) && ! $phone) {
            throw ValidationException::withMessages(['phone' => ['Please enter a valid phone number.']]);
        }
        if ($phone && User::where('phone', $phone)->exists()) {
            throw ValidationException::withMessages(['phone' => ['This phone number already has an account.']]);
        }
        $password = ($data['password'] ?? null) ?: Passwords::generate();
        $u = User::create([
            'tenant_id' => $request->user()->tenant_id, 'name' => trim($data['name']), 'role' => 'teacher',
            'email' => isset($data['email']) ? strtolower($data['email']) : null, 'phone' => $phone, 'password' => $password,
        ]);

        return response()->json(['teacher' => ['id' => $u->id, 'name' => $u->name], 'credentials' => [['who' => 'teacher', 'name' => $u->name, 'login' => $u->email ?? $u->phone, 'password' => $password]]], 201);
    }

    /** PUT /admin/teachers/{id} — edit a teacher's name, contact, or block / unblock the login. */
    /** Remove a student from the institution: they can no longer sign in; the record is kept (soft delete). */
    public function destroy(Request $request, int $id)
    {
        $u = User::where('tenant_id', $request->user()->tenant_id)->where('role', 'student')->findOrFail($id);
        $u->tokens()->delete();
        $u->delete();

        return response()->json(['ok' => true]);
    }

    /** Recycle bin: students that were removed, newest first (they can be restored). */
    public function removed(Request $request)
    {
        return User::onlyTrashed()->where('tenant_id', $request->user()->tenant_id)->where('role', 'student')
            ->orderByDesc('deleted_at')->limit(500)->get(['id', 'name', 'admission_no', 'class_id', 'deleted_at'])
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'admission_no' => $u->admission_no, 'removed_at' => $u->deleted_at?->toIso8601String()]);
    }

    public function restore(Request $request, int $id)
    {
        $u = User::onlyTrashed()->where('tenant_id', $request->user()->tenant_id)->where('role', 'student')->findOrFail($id);
        $u->restore();

        return response()->json(['ok' => true]);
    }

    /** A student's photo (or remove it with remove=1). */
    public function photo(Request $request, int $id)
    {
        $u = User::where('tenant_id', $request->user()->tenant_id)->whereIn('role', ['student', 'teacher'])->findOrFail($id);
        $request->validate(['photo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:3072'], 'remove' => ['nullable', 'boolean']]);
        $u->photo_path && Storage::disk('public')->delete($u->photo_path);
        $u->update(['photo_path' => $request->hasFile('photo') ? $request->file('photo')->store("photos/{$u->tenant_id}", 'public') : null]);

        return ['photo_url' => $u->photo_path ? Storage::disk('public')->url($u->photo_path) : null];
    }

    /** Other admins of this institution. */
    public function admins(Request $request)
    {
        return User::where('tenant_id', $request->user()->tenant_id)->where('role', 'admin')->orderBy('id')->get(['id', 'name', 'email', 'phone', 'blocked'])
            ->map(fn ($a) => $a->toArray() + ['you' => $a->id === $request->user()->id]);
    }

    public function storeAdmin(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:80', new PersonName],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'phone' => ['nullable', 'string', 'max:30', new PhoneNumber],
            'password' => ['required', 'string', 'max:100', new StrongPassword],
        ]);
        $a = User::create(['name' => trim($data['name']), 'email' => $data['email'], 'phone' => $data['phone'] ?? null,
            'password' => $data['password'], 'role' => 'admin', 'tenant_id' => $request->user()->tenant_id]);

        return response()->json(['id' => $a->id, 'name' => $a->name, 'email' => $a->email], 201);
    }

    public function destroyAdmin(Request $request, int $id)
    {
        $me = $request->user();
        $a = User::where('tenant_id', $me->tenant_id)->where('role', 'admin')->findOrFail($id);
        if ($a->id === $me->id) {
            throw ValidationException::withMessages(['admin' => 'You cannot remove yourself.']);
        }
        $a->tokens()->delete();
        $a->delete();

        return response()->json(['ok' => true]);
    }

    public function updateTeacher(Request $request, int $id)
    {
        $u = User::where('tenant_id', $request->user()->tenant_id)->where('role', 'teacher')->findOrFail($id);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'min:2', 'max:80', new PersonName],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:30', new PhoneNumber],
            'blocked' => ['sometimes', 'boolean'],
        ]);
        $fill = [];
        if (isset($data['name'])) {
            $fill['name'] = trim($data['name']);
        }
        if (array_key_exists('email', $data)) {
            $email = $data['email'] ? strtolower($data['email']) : null;
            if ($email && User::where('email', $email)->whereKeyNot($u->id)->exists()) {
                throw ValidationException::withMessages(['email' => ['This email already has an account.']]);
            }
            $fill['email'] = $email;
        }
        if (array_key_exists('phone', $data)) {
            $phone = $data['phone'] ? Phone::normalize($data['phone']) : null;
            if ($phone && User::where('phone', $phone)->whereKeyNot($u->id)->exists()) {
                throw ValidationException::withMessages(['phone' => ['This phone number already has an account.']]);
            }
            $fill['phone'] = $phone;
        }
        if (! ($fill['email'] ?? $u->email) && ! ($fill['phone'] ?? $u->phone)) {
            throw ValidationException::withMessages(['email' => ['A teacher needs an email or a phone number to log in.']]);
        }
        if (array_key_exists('blocked', $data)) {
            $fill['blocked'] = (bool) $data['blocked'];
        }
        $u->forceFill($fill)->save();
        if (! empty($data['blocked'])) {
            $u->tokens()->delete();
        }
        Log::info('Teacher edited', ['by' => $request->user()->id, 'teacher' => $u->id, 'fields' => array_keys($fill)]);

        return $this->showTeacher($request, $u->id);
    }

    /** DELETE /admin/teachers/{id} — remove a teacher who has no classes. The account is kept in the trash (soft delete). */
    public function destroyTeacher(Request $request, int $id)
    {
        $tid = $request->user()->tenant_id;
        $u = User::where('tenant_id', $tid)->where('role', 'teacher')->findOrFail($id);
        $hasBatches = Batch::where('tenant_id', $tid)->get()
            ->contains(fn ($b) => $b->class_teacher_id === $u->id || in_array($u->id, array_map('intval', array_values($b->subject_teachers ?? [])), true));
        if ($hasBatches) {
            throw ValidationException::withMessages(['teacher' => ['This teacher still has classes. Move them to another teacher in Batches first, or block the login instead.']]);
        }
        $u->tokens()->delete();
        $u->delete();
        Log::warning('Teacher removed', ['by' => $request->user()->id, 'teacher' => $u->id]);

        return response()->noContent();
    }

    private function row(User $u): array
    {
        return [
            'id' => $u->id, 'name' => $u->name, 'admission_no' => $u->admission_no, 'photo_url' => $u->photoUrl(),
            'cls' => $u->schoolClass?->label, 'class_id' => $u->class_id, 'board' => $u->schoolClass?->board?->code, 'syllabus' => $u->class_id ? ($u->syllabus ?? 'general') : null,
            'parent' => $u->parent?->name, 'parent_phone' => $u->parent?->phone, 'blocked' => (bool) $u->blocked,
        ];
    }
}
