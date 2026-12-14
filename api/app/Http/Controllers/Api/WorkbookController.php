<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\CourseItem;
use App\Support\Workbook;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;

/**
 * Interactive HTML workbooks: a student sends the saved copy, the teacher marks it (tick, star, marks, comment, redo),
 * and every mark stays on the student's record. Rows belong to the student + lesson workbook, not to the uploaded file,
 * so deleting and re-uploading a workbook keeps all marks and the new file picks up where the old one stopped.
 */
class WorkbookController extends Controller
{
    /** The same workbook even after it is deleted and uploaded again: lesson + title. */
    public static function keyFor(CourseItem $item): string
    {
        return ($item->course_lesson_id ?: 0).':'.substr(md5(mb_strtolower(trim($item->title))), 0, 12);
    }

    private function row(object $w): array
    {
        $marks = json_decode($w->marks ?? '[]', true) ?: [];

        return [
            'id' => $w->id, 'title' => $w->title, 'course' => $w->course_title, 'lesson' => $w->lesson_title,
            'course_id' => $w->course_id, 'item_id' => $w->course_item_id,
            'status' => $w->status, 'answers' => (int) $w->answers_count,
            'marks_obtained' => $w->marks_obtained, 'marks_out_of' => $w->marks_out_of,
            'percent' => $w->marks_obtained !== null && $w->marks_out_of ? (int) round($w->marks_obtained * 100 / $w->marks_out_of) : null,
            'ticks' => (int) $w->ticks, 'stars' => (int) $w->stars, 'marks' => array_count_values($marks),
            'comment' => $w->comment,
            'submitted_at' => Carbon::parse($w->created_at)->toIso8601String(),
            'reviewed_at' => $w->reviewed_at ? Carbon::parse($w->reviewed_at)->toIso8601String() : null,
        ];
    }

    private function mineQuery(int $userId, CourseItem $item)
    {
        return DB::table('workbook_submissions')->where('user_id', $userId)
            ->where(fn ($q) => $q->where('course_item_id', $item->id)->orWhere('workbook_key', self::keyFor($item)));
    }

    /** The submission the student's workbook resumes from (newest reviewed copy, else newest saved copy). */
    public static function resumeFor(int $userId, CourseItem $item): ?object
    {
        return DB::table('workbook_submissions')->where('user_id', $userId)
            ->where(fn ($q) => $q->where('course_item_id', $item->id)->orWhere('workbook_key', self::keyFor($item)))
            ->latest('id')->first();
    }

    /** GET /course-items/{item}/workbook — my hand-ins for this workbook, newest first. */
    public function mine(Request $request, CourseItem $item, CourseBuilderController $builder)
    {
        $builder->assertCanOpenPublic($request->user(), $item);

        return $this->mineQuery($request->user()->id, $item)->latest('id')->limit(10)->get()->map(fn ($w) => $this->row($w))->values();
    }

    /** POST /course-items/{item}/workbook — hand in my saved HTML copy. */
    public function submit(Request $request, CourseItem $item, CourseBuilderController $builder)
    {
        $user = $request->user();
        $builder->assertCanOpenPublic($user, $item);
        abort_unless($item->kind === 'html', 404);
        abort_unless($user->courses()->whereKey($item->course_id)->exists(), 403, 'Join the course to send your work.');
        $request->validate(['file' => ['required', 'file', 'max:12288', 'extensions:html,htm']]);
        $html = (string) file_get_contents($request->file('file')->getRealPath());
        $saved = Workbook::saved($html);
        abort_unless($saved, 422, 'This is not a saved workbook copy.');
        abort_if(Workbook::answerCount($saved) === 0, 422, 'Write at least one answer before sending.');
        $key = self::keyFor($item);
        abort_if(DB::table('workbook_submissions')->where('user_id', $user->id)->where('workbook_key', $key)->count() >= 40, 422, 'Too many copies sent for this workbook.');
        $html = preg_replace('#<script id="noon-bridge">.*?</script>#s', '', $html) ?? $html;
        $path = "workbook-copies/{$item->course_id}/".Str::uuid().'.html';
        Storage::disk('local')->put($path, $html);
        DB::table('workbook_submissions')->insert([
            'user_id' => $user->id, 'course_id' => $item->course_id, 'course_lesson_id' => $item->course_lesson_id, 'course_item_id' => $item->id,
            'workbook_key' => $key, 'title' => Str::limit($item->title, 150, ''), 'course_title' => Str::limit((string) $item->course?->title, 150, ''),
            'lesson_title' => Str::limit((string) $item->lesson?->title, 150, ''), 'file_path' => $path,
            'answers_count' => Workbook::answerCount($saved), 'status' => 'submitted', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $this->mine($request, $item, $builder);
    }

    /** GET /me/workbooks — my workbook results (academic growth). */
    public function me(Request $request)
    {
        return $this->summary($request->user()->id);
    }

    /** GET {manage}/students/{id}/workbooks */
    public function student(Request $request, int $id)
    {
        $u = DB::table('users')->where('id', $id)->first();
        abort_unless($u && ($request->user()->hasRole('super') || $u->tenant_id === $request->user()->tenant_id), 404);

        return $this->summary($id);
    }

    /** The workbook item that now stands in for one that was deleted and uploaded again. */
    private function currentItemId(object $w): ?int
    {
        if (! $w->course_lesson_id) {
            return null;
        }

        return CourseItem::where('course_lesson_id', $w->course_lesson_id)->where('kind', 'html')->get()->first(fn ($i) => self::keyFor($i) === $w->workbook_key)?->id;
    }

    private function summary(int $userId): array
    {
        $all = DB::table('workbook_submissions')->where('user_id', $userId)->orderBy('id')->get();
        $latest = $all->groupBy('workbook_key')->map(fn ($g) => $g->last())->sortByDesc('id')->values();
        $done = $latest->filter(fn ($w) => $w->marks_obtained !== null && $w->marks_out_of);
        $pct = $done->count() ? (int) round($done->avg(fn ($w) => $w->marks_obtained * 100 / $w->marks_out_of)) : null;

        return [
            'summary' => [
                'workbooks' => $latest->count(), 'reviewed' => $latest->where('status', 'reviewed')->count(), 'redo' => $latest->where('status', 'redo')->count(),
                'waiting' => $latest->where('status', 'submitted')->count(), 'average' => $pct,
                'stars' => (int) $latest->sum('stars'), 'ticks' => (int) $latest->sum('ticks'),
            ],
            'items' => $latest->map(fn ($w) => $this->row($w) + ['item_id' => $w->course_item_id ?: $this->currentItemId($w)] + [
                'attempts' => $all->where('workbook_key', $w->workbook_key)->count(),
                'history' => $all->where('workbook_key', $w->workbook_key)->filter(fn ($x) => $x->marks_obtained !== null && $x->marks_out_of)
                    ->map(fn ($x) => ['at' => Carbon::parse($x->reviewed_at ?? $x->created_at)->toIso8601String(), 'percent' => (int) round($x->marks_obtained * 100 / $x->marks_out_of)])->values(),
            ])->values(),
        ];
    }

    /** GET {manage}/courses/{course}/workbooks — newest copy per student and workbook. */
    public function staffIndex(Request $request, Course $course)
    {
        $user = $request->user();
        $rows = DB::table('workbook_submissions as w')->join('users as u', 'u.id', '=', 'w.user_id')
            ->where('w.course_id', $course->id)
            ->when(! $user->hasRole('super'), fn ($q) => $q->where('u.tenant_id', $user->tenant_id))
            ->orderByDesc('w.id')->limit(500)->get(['w.*', 'u.name as student', 'u.admission_no']);

        return $rows->unique(fn ($w) => $w->user_id.'|'.$w->workbook_key)->values()
            ->map(fn ($w) => $this->row($w) + ['student' => $w->student, 'admission_no' => $w->admission_no, 'user_id' => $w->user_id]);
    }

    private function staffSub(Request $request, int $id): object
    {
        $user = $request->user();
        $w = DB::table('workbook_submissions as w')->join('users as u', 'u.id', '=', 'w.user_id')->where('w.id', $id)
            ->when(! $user->hasRole('super'), fn ($q) => $q->where('u.tenant_id', $user->tenant_id))->first(['w.*', 'u.name as student']);
        abort_unless($w, 404);

        return $w;
    }

    /** GET {manage}/workbooks/{id}/open — everything the review screen needs. */
    public function open(Request $request, int $id)
    {
        $w = $this->staffSub($request, $id);
        $item = $w->course_item_id ? CourseItem::find($w->course_item_id) : null;
        $item ??= CourseItem::where('course_lesson_id', $w->course_lesson_id)->where('kind', 'html')->whereNotNull('file_path')->get()
            ->first(fn ($i) => self::keyFor($i) === $w->workbook_key);
        $review = null;
        if ($item && $item->file_path && Storage::disk('local')->exists($item->file_path) && Workbook::isReviewFile(Storage::disk('local')->get($item->file_path))) {
            $review = rtrim(config('app.url'), '/').URL::temporarySignedRoute('course-items.html', now()->addHours(3), ['id' => $item->id, 'm' => 'review'], absolute: false);
        }
        $file = rtrim(config('app.url'), '/').URL::temporarySignedRoute('workbooks.file', now()->addHours(3), ['id' => $w->id], absolute: false);

        return ['review_url' => $review, 'file_url' => $file, 'student' => $w->student, 'title' => $w->title, 'answers' => (int) $w->answers_count, 'submission' => $this->row($w),
            'file_name' => 'Work-'.Str::slug($w->student ?: 'student').'.html'];
    }

    /** POST {manage}/workbooks/{id}/review — save marks, comment, redo and (optionally) the reviewed copy. */
    public function review(Request $request, int $id)
    {
        $w = $this->staffSub($request, $id);
        $data = $request->validate([
            'file' => ['nullable', 'file', 'max:12288', 'extensions:html,htm'],
            'marks_obtained' => ['nullable', 'integer', 'min:0', 'max:1000'], 'marks_out_of' => ['nullable', 'integer', 'min:1', 'max:1000'],
            'comment' => ['nullable', 'string', 'max:1000'], 'redo' => ['nullable', 'boolean'],
        ]);
        $upd = ['updated_at' => now(), 'reviewed_at' => now(), 'reviewed_by' => $request->user()->id, 'comment' => $data['comment'] ?? null,
            'status' => ! empty($data['redo']) ? 'redo' : 'reviewed'];
        if ($request->hasFile('file')) {
            $html = (string) file_get_contents($request->file('file')->getRealPath());
            $saved = Workbook::saved($html);
            abort_unless($saved, 422, 'This is not a reviewed workbook copy.');
            $marks = Workbook::marks($saved);
            $c = array_count_values($marks);
            $path = "workbook-copies/{$w->course_id}/".Str::uuid().'.html';
            Storage::disk('local')->put($path, preg_replace('#<script id="noon-bridge">.*?</script>#s', '', $html) ?? $html);
            if ($w->reviewed_path) {
                Storage::disk('local')->delete($w->reviewed_path);
            }
            $upd += ['reviewed_path' => $path, 'marks' => json_encode($marks), 'ticks' => $c['tick'] ?? 0, 'stars' => array_sum($c) - ($c['tick'] ?? 0)];
        }
        $out = $data['marks_out_of'] ?? ($w->marks_out_of ?: ($w->answers_count ?: null));
        $got = $data['marks_obtained'] ?? null;
        $upd += ['marks_out_of' => $out, 'marks_obtained' => $got !== null && $out ? min($got, $out) : $got];
        DB::table('workbook_submissions')->where('id', $w->id)->update($upd);

        return $this->row(DB::table('workbook_submissions')->where('id', $w->id)->first());
    }

    /** The saved copy itself (signed link only; shown as a download, never run). */
    public function file(int $id)
    {
        $w = DB::table('workbook_submissions')->where('id', $id)->first();
        abort_unless($w && Storage::disk('local')->exists($w->file_path), 404);

        return response(Storage::disk('local')->get($w->file_path), 200, [
            'Content-Type' => 'text/plain; charset=utf-8', 'Content-Disposition' => 'attachment; filename="work.html"',
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, max-age=300',
        ]);
    }
}
