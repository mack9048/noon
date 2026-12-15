<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\ActivitySubmission;
use App\Models\Course;
use App\Models\User;
use App\Support\ActivityKit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Activities: an HTML page the child does in the app (draw, write, colour — the Noon kit is added) and/or a PDF to print.
 * The child hands in the finished page or a photo of the paper; a teacher checks it (pen marks, marks, comment, voice note, redo).
 */
class ActivityController extends Controller
{
    private const SANDBOX = 'sandbox allow-scripts allow-pointer-lock allow-modals allow-forms';

    private static function signed(string $name, array $params, int $hours = 3): string
    {
        return rtrim(config('app.url'), '/').URL::temporarySignedRoute($name, now()->addHours($hours), $params, absolute: false);
    }

    private function visible(User $user, int $id): Activity
    {
        $a = Activity::findOrFail($id);
        if (! $user->hasRole('super')) {
            abort_unless($a->status === 'live' && Activity::whereKey($a->id)->forClassesOf($user)->exists(), 404);
        }

        return $a;
    }

    private function subRow(ActivitySubmission $s, bool $owner = false): array
    {
        return [
            'id' => $s->id, 'activity_id' => $s->activity_id, 'source' => $s->source, 'mime' => $s->mime, 'file_name' => $s->file_name,
            'status' => $s->status, 'marks_obtained' => $s->marks_obtained, 'marks_out_of' => $s->marks_out_of, 'comment' => $s->comment,
            'at' => $s->created_at?->toIso8601String(), 'reviewed_at' => $s->reviewed_at?->toIso8601String(),
            'voice_url' => $s->voice_path ? self::signed('activity-submissions.file', ['id' => $s->id, 'f' => 'voice']) : null,
            // What the child sees: the teacher's marked copy when there is one, else their own work.
            'view_url' => $owner ? $this->viewUrl($s, $s->reviewed_path ? 'reviewed' : 'work', 'view') : null,
            'file_url' => $owner && $s->source === 'upload' ? self::signed('activity-submissions.file', ['id' => $s->id, 'f' => 'work']) : null,
            'has_review_copy' => (bool) $s->reviewed_path,
        ];
    }

    private function viewUrl(ActivitySubmission $s, string $which, string $mode): ?string
    {
        if ($which === 'work' && $s->source === 'upload' && ! str_starts_with((string) $s->mime, 'image/')) {
            return null; // a PDF of the paper: opened as a file, not as a page
        }

        return self::signed('activity-submissions.view', ['id' => $s->id, 'w' => $which, 'm' => $mode]);
    }

    /* ---------- Students ---------- */

    /** GET /activities — the activities for my classes, with how far I got. */
    public function index(Request $request)
    {
        $user = $request->user();
        $list = Activity::where('status', 'live')->forClassesOf($user)->orderBy('position')->orderBy('id')->get();
        $latest = ActivitySubmission::where('user_id', $user->id)->whereIn('activity_id', $list->pluck('id'))->orderByDesc('id')->get()->unique('activity_id')->keyBy('activity_id');

        return $list->map(fn (Activity $a) => $a->toApp() + ['mine' => ($s = $latest->get($a->id)) ? [
            'status' => $s->status, 'marks_obtained' => $s->marks_obtained, 'marks_out_of' => $s->marks_out_of, 'at' => $s->created_at?->toIso8601String(),
        ] : null])->values();
    }

    /** GET /activities/{id} — open it: links to the page (with the kit) and the printable PDF, and my hand-ins with the teacher's feedback. */
    public function show(Request $request, int $id)
    {
        $user = $request->user();
        $a = $this->visible($user, $id);

        return $a->toApp() + [
            'html_url' => $a->html_path ? self::signed('activities.html', ['id' => $a->id, 'm' => 'student']) : null,
            'pdf_url' => $a->pdf_path ? self::signed('activities.pdf', ['id' => $a->id]) : null,
            'can_submit' => ! $user->hasRole('super', 'admin', 'teacher'),
            'mine' => ActivitySubmission::where('activity_id', $a->id)->where('user_id', $user->id)->orderByDesc('id')->limit(20)->get()->map(fn ($s) => $this->subRow($s, true))->values(),
        ];
    }

    /** POST /activities/{id}/submit — hand in the finished page (html) or a photo / PDF of the paper (file). */
    public function submit(Request $request, int $id)
    {
        $user = $request->user();
        abort_if($user->hasRole('super', 'admin', 'teacher'), 403, 'Only students hand in activities.');
        $a = $this->visible($user, $id);
        $request->validate([
            'html' => ['required_without:file', 'nullable', 'string', 'max:15000000'],
            'file' => ['required_without:html', 'nullable', 'file', 'max:15360', 'mimes:jpg,jpeg,png,webp,pdf'],
        ], ['file.mimes' => 'Send a photo (JPG, PNG) or a PDF.', 'file.max' => 'The file is too big (15 MB at most).']);
        abort_if(ActivitySubmission::where('activity_id', $a->id)->where('user_id', $user->id)->count() >= 30, 422, 'You have already handed this in 30 times.');
        $dir = "activity-work/{$a->id}";
        if ($request->hasFile('file')) {
            $f = $request->file('file');
            $ext = strtolower($f->getClientOriginalExtension() ?: $f->extension() ?: 'bin');
            $data = ['source' => 'upload', 'file_path' => $f->storeAs($dir, Str::uuid().'.'.$ext, 'local'), 'file_name' => Str::limit($f->getClientOriginalName() ?: 'work', 150, ''), 'mime' => $f->getMimeType()];
        } else {
            $path = "$dir/".Str::uuid().'.html';
            Storage::disk('local')->put($path, (string) $request->input('html'));
            $data = ['source' => 'online', 'file_path' => $path, 'file_name' => 'work.html', 'mime' => 'text/html'];
        }
        $mine = $user->courses()->pluck('courses.id')->all();
        $courseId = collect($a->course_ids ?? [])->first(fn ($c) => in_array($c, $mine)) ?? ($mine[0] ?? null);
        $s = ActivitySubmission::create($data + ['activity_id' => $a->id, 'user_id' => $user->id, 'course_id' => $courseId, 'status' => 'submitted']);

        return response()->json($this->subRow($s, true), 201);
    }

    /* ---------- Teachers: checking ---------- */

    private function canCheck(User $staff, ActivitySubmission $s): bool
    {
        if ($staff->hasRole('super')) {
            return true;
        }
        $student = $s->user;

        return ($student && $staff->tenant_id && $student->tenant_id === $staff->tenant_id)
            || ($s->course_id && Course::withTrashed()->whereKey($s->course_id)->where('teacher_id', $staff->id)->exists());
    }

    /** GET /activity-submissions?status=submitted|reviewed|all — work to check (my students / my classes). */
    public function staffIndex(Request $request)
    {
        $staff = $request->user();
        $status = $request->query('status', 'submitted');
        $q = ActivitySubmission::with(['activity:id,title,subject', 'user:id,name,admission_no,tenant_id'])->orderByDesc('id')->limit(400);
        if ($status === 'submitted') {
            $q->where('status', 'submitted');
        } elseif ($status === 'reviewed') {
            $q->whereIn('status', ['reviewed', 'redo']);
        }
        if (! $staff->hasRole('super')) {
            $mine = Course::where('teacher_id', $staff->id)->pluck('id');
            $q->where(fn ($w) => $w->whereIn('course_id', $mine)->orWhereHas('user', fn ($u) => $u->where('tenant_id', $staff->tenant_id ?: -1)));
        }
        $courses = Course::withTrashed()->pluck('title', 'id');

        return $q->get()->map(fn ($s) => $this->subRow($s) + [
            'activity' => $s->activity?->title, 'subject' => $s->activity?->subject, 'student' => $s->user?->name,
            'admission_no' => $s->user?->admission_no, 'class' => $s->course_id ? ($courses[$s->course_id] ?? null) : null,
        ])->values();
    }

    /** GET /activity-submissions/{id}/open — the child's work, ready to mark with the pen. */
    public function staffOpen(Request $request, int $id)
    {
        $s = ActivitySubmission::with('activity', 'user')->findOrFail($id);
        abort_unless($this->canCheck($request->user(), $s), 404);
        $pdf = $s->source === 'upload' && ! str_starts_with((string) $s->mime, 'image/');

        return $this->subRow($s) + [
            'activity' => $s->activity?->title, 'student' => $s->user?->name,
            'kind' => $pdf ? 'pdf' : ($s->source === 'upload' ? 'image' : 'html'),
            // Re-checking starts from the teacher's earlier marked copy.
            'review_url' => $pdf ? null : $this->viewUrl($s, $s->reviewed_path ? 'reviewed' : 'work', 'review'),
            'work_file_url' => self::signed('activity-submissions.file', ['id' => $s->id, 'f' => 'work']),
            'history' => ActivitySubmission::where('activity_id', $s->activity_id)->where('user_id', $s->user_id)->orderByDesc('id')->limit(20)->get()
                ->map(fn ($x) => ['id' => $x->id, 'status' => $x->status, 'at' => $x->created_at?->toIso8601String(), 'marks_obtained' => $x->marks_obtained, 'marks_out_of' => $x->marks_out_of])->values(),
        ];
    }

    /** POST /activity-submissions/{id}/review — marks, comment, voice note, the pen-marked copy, and whether to redo. */
    public function review(Request $request, int $id)
    {
        $s = ActivitySubmission::with('user')->findOrFail($id);
        abort_unless($this->canCheck($request->user(), $s), 404);
        $data = $request->validate([
            'marks_obtained' => ['nullable', 'numeric', 'min:0', 'max:1000'],
            'marks_out_of' => ['nullable', 'numeric', 'min:0', 'max:1000'],
            'comment' => ['nullable', 'string', 'max:3000'],
            'redo' => ['nullable', 'boolean'],
            'html' => ['nullable', 'string', 'max:20000000'],
            'voice' => ['nullable', 'file', 'max:10240', 'extensions:webm,ogg,oga,mp3,m4a,mp4,wav,aac'],
            'remove_voice' => ['nullable', 'boolean'],
        ], ['voice.extensions' => 'The voice note could not be read. Record it again.']);
        if (isset($data['marks_obtained'], $data['marks_out_of']) && $data['marks_out_of'] > 0) {
            abort_if($data['marks_obtained'] > $data['marks_out_of'], 422, 'Marks cannot be more than the total.');
        }
        $dir = "activity-work/{$s->activity_id}";
        $update = [
            'marks_obtained' => $data['marks_obtained'] ?? null, 'marks_out_of' => $data['marks_out_of'] ?? null, 'comment' => $data['comment'] ?? null,
            'status' => $request->boolean('redo') ? 'redo' : 'reviewed', 'reviewed_by' => $request->user()->id, 'reviewed_at' => now(),
        ];
        if (! empty($data['html'])) {
            $old = $s->reviewed_path;
            Storage::disk('local')->put($update['reviewed_path'] = "$dir/review-".Str::uuid().'.html', $data['html']);
            if ($old) {
                Storage::disk('local')->delete($old);
            }
        }
        if ($request->hasFile('voice') || $request->boolean('remove_voice')) {
            if ($s->voice_path) {
                Storage::disk('local')->delete($s->voice_path);
            }
            $update['voice_path'] = null;
            if ($request->hasFile('voice')) {
                $v = $request->file('voice');
                $update['voice_path'] = $v->storeAs($dir, 'voice-'.Str::uuid().'.'.strtolower($v->getClientOriginalExtension() ?: 'webm'), 'local');
            }
        }
        $s->update($update);

        return $this->subRow($s->fresh());
    }

    /* ---------- Signed files (sandboxed) ---------- */

    private static function page(string $html)
    {
        return response($html, 200, [
            'Content-Type' => 'text/html; charset=utf-8', 'Content-Security-Policy' => self::SANDBOX,
            'X-Content-Type-Options' => 'nosniff', 'Referrer-Policy' => 'no-referrer', 'Cache-Control' => 'private, max-age=300',
        ]);
    }

    public function html(Request $request, int $id)
    {
        $a = Activity::withTrashed()->findOrFail($id);
        abort_unless($a->html_path && Storage::disk('local')->exists($a->html_path), 404);

        return self::page(ActivityKit::withKit(Storage::disk('local')->get($a->html_path), (string) $request->query('m', 'student')));
    }

    public function pdf(int $id)
    {
        $a = Activity::withTrashed()->findOrFail($id);
        abort_unless($a->pdf_path && Storage::disk('local')->exists($a->pdf_path), 404);

        return Storage::disk('local')->response($a->pdf_path, Str::slug($a->title ?: 'activity').'.pdf', ['Content-Type' => 'application/pdf', 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, max-age=600']);
    }

    public function subView(Request $request, int $id)
    {
        $s = ActivitySubmission::with('activity')->findOrFail($id);
        $path = $request->query('w') === 'reviewed' && $s->reviewed_path ? $s->reviewed_path : $s->file_path;
        abort_unless(Storage::disk('local')->exists($path), 404);
        $bytes = Storage::disk('local')->get($path);
        if ($path === $s->file_path && $s->source === 'upload') {
            abort_unless(str_starts_with((string) $s->mime, 'image/'), 404);
            $bytes = ActivityKit::imagePage($bytes, (string) $s->mime, $s->activity?->title ?? 'Work');
        }

        return self::page(ActivityKit::withKit($bytes, (string) $request->query('m', 'view')));
    }

    public function subFile(Request $request, int $id)
    {
        $s = ActivitySubmission::findOrFail($id);
        $f = $request->query('f');
        $path = $f === 'voice' ? $s->voice_path : ($f === 'reviewed' ? $s->reviewed_path : $s->file_path);
        abort_unless($path && Storage::disk('local')->exists($path), 404);
        if (str_ends_with($path, '.html')) {
            return response(Storage::disk('local')->get($path), 200, ['Content-Type' => 'text/plain; charset=utf-8', 'Content-Disposition' => 'attachment; filename="work.html"', 'X-Content-Type-Options' => 'nosniff']);
        }
        $mime = $f === 'voice' ? (Storage::disk('local')->mimeType($path) ?: 'audio/webm') : ($s->mime ?: 'application/octet-stream');
        if ($f === 'voice' && str_starts_with($mime, 'video/')) {
            $mime = 'audio/'.substr($mime, 6);
        }

        return Storage::disk('local')->response($path, null, ['Content-Type' => $mime, 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, max-age=600']);
    }

    /* ---------- Super admin: the activity library ---------- */

    public function adminIndex(Request $request)
    {
        $q = $request->boolean('deleted') ? Activity::onlyTrashed()->latest('deleted_at') : Activity::orderBy('position')->orderBy('id');
        $waiting = ActivitySubmission::where('status', 'submitted')->selectRaw('activity_id, count(*) as n')->groupBy('activity_id')->pluck('n', 'activity_id');

        return $q->get()->map(fn (Activity $a) => $a->toApp(true) + ['to_check' => (int) ($waiting[$a->id] ?? 0), 'deleted_at' => $a->deleted_at?->toIso8601String()]);
    }

    public function adminShow(int $id)
    {
        $a = Activity::withTrashed()->findOrFail($id);

        return $a->toApp(true) + [
            'html_url' => $a->html_path ? self::signed('activities.html', ['id' => $a->id, 'm' => 'student']) : null,
            'pdf_url' => $a->pdf_path ? self::signed('activities.pdf', ['id' => $a->id]) : null,
        ];
    }

    public function store(Request $request)
    {
        $data = $this->validated($request, true);
        abort_unless($request->hasFile('html') || $request->hasFile('pdf'), 422, 'Add the activity as an HTML file, a PDF, or both.');
        $data += $this->files($request, null);
        $data['position'] = (int) Activity::max('position') + 1;
        $data['created_by'] = $request->user()->id;

        return response()->json(Activity::create($data)->toApp(true), 201);
    }

    /** POST (not PUT) so files can be sent with the form. */
    public function update(Request $request, int $id)
    {
        $a = Activity::findOrFail($id);
        $data = $this->validated($request, false) + $this->files($request, $a);
        $a->fill($data);
        abort_unless($a->html_path || $a->pdf_path, 422, 'An activity needs an HTML file or a PDF.');
        $a->save();

        return $a->fresh()->toApp(true);
    }

    public function destroy(int $id)
    {
        Activity::findOrFail($id)->delete(); // to the bin; files and hand-ins stay

        return response()->noContent();
    }

    public function restore(int $id)
    {
        $a = Activity::onlyTrashed()->findOrFail($id);
        $a->restore();

        return $a->toApp(true);
    }

    private function validated(Request $request, bool $creating): array
    {
        $data = $request->validate([
            'title' => [$creating ? 'required' : 'sometimes', 'string', 'max:150'],
            'subject' => ['nullable', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:1000'],
            'status' => ['sometimes', Rule::in(['live', 'draft'])],
            'html' => ['nullable', 'file', 'max:20480', 'extensions:html,htm'],
            'pdf' => ['nullable', 'file', 'max:51200', 'extensions:pdf'],
            'thumbnail' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:3072'],
        ], ['html.extensions' => 'Choose the activity\'s .html file.', 'pdf.extensions' => 'Choose a PDF file.']);
        unset($data['html'], $data['pdf'], $data['thumbnail']);
        if ($request->has('course_ids')) {
            $data['course_ids'] = Activity::courseIdsFrom($request);
        }

        return $data;
    }

    private function files(Request $request, ?Activity $a): array
    {
        $out = [];
        foreach (['html' => 'html', 'pdf' => 'pdf'] as $field => $ext) {
            if ($request->hasFile($field)) {
                if ($a && $a->{$field.'_path'}) {
                    Storage::disk('local')->delete($a->{$field.'_path'});
                }
                $out[$field.'_path'] = $request->file($field)->storeAs('activities', Str::uuid().'.'.$ext, 'local');
            } elseif ($a && $request->boolean('remove_'.$field) && $a->{$field.'_path'}) {
                Storage::disk('local')->delete($a->{$field.'_path'});
                $out[$field.'_path'] = null;
            }
        }
        if ($request->hasFile('thumbnail')) {
            $out['thumbnail_url'] = Storage::disk('public')->url($request->file('thumbnail')->store('activities/thumbs', 'public'));
        } elseif ($request->boolean('remove_thumbnail')) {
            $out['thumbnail_url'] = null;
        }

        return $out;
    }
}
