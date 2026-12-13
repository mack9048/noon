<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Course;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Courses made by institution admins go to Noon Learn (super admin) for approval.
 * Also: course logo upload for super admin and for the institution that owns a course.
 */
class CourseRequestController extends Controller
{
    /** POST /admin/courses — an institution admin creates a course; it waits for approval. */
    /** The institution takes back a course it submitted: allowed until it is published; the record is kept (soft delete). */
    public function destroy(Request $request, Course $course)
    {
        $user = $request->user();
        abort_unless($user->tenant_id && $course->tenant_id === $user->tenant_id, 404);
        if ($course->status === 'published') {
            throw ValidationException::withMessages(['course' => 'This course is already published. Ask Noon Learn to take it down.']);
        }
        $course->delete();

        return response()->json(['ok' => true]);
    }

    public function store(Request $request)
    {
        $user = $request->user();
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'description' => ['required', 'string', 'min:3', 'max:500'],
            'category' => ['required', 'string', 'max:60'],
            'level' => ['nullable', 'string', 'max:30'],
            'cover' => ['nullable', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'visibility' => ['required', Rule::in(['all', 'madrasa'])],
            'is_free' => ['boolean'],
            'price' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'offer_price' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'lessons' => ['required', 'array', 'min:1', 'max:200'],
            'lessons.*' => ['string', 'max:160'],
            'trial_days' => ['sometimes', 'integer', 'min:0', 'max:60'],
            'trial_lessons' => ['sometimes', 'integer', 'min:0', 'max:50'],
            'board_id' => ['nullable', 'integer', Rule::exists('boards', 'id')],
            'syllabus' => ['nullable', 'in:general,english'],
            'class_id' => ['nullable', 'integer', Rule::exists('school_classes', 'id')],
        ]);
        if (empty($data['is_free']) && (empty($data['price']) || $data['price'] < 1)) {
            throw ValidationException::withMessages(['price' => ['Enter the course price.']]);
        }
        if (! empty($data['offer_price']) && ! empty($data['price']) && $data['offer_price'] >= $data['price']) {
            throw ValidationException::withMessages(['offer_price' => ['The offer price must be less than the price.']]);
        }
        $data = CourseController::checkMadrasa($data);
        $course = Course::create(collect($data)->except('lessons')->all() + ['tenant_id' => $user->tenant_id, 'status' => 'pending', 'level' => $data['level'] ?? 'Beginner']);
        foreach ($data['lessons'] ?? [] as $i => $title) {
            $course->lessons()->create(['title' => $title, 'position' => $i + 1]);
        }

        return response()->json($this->row($course->load(['items', 'lessons', 'madrasa'])), 201);
    }

    /** GET /super/approvals — courses from institutions (waiting first). */
    public function index()
    {
        return Course::with(['items', 'lessons', 'madrasa', 'teacher'])->whereNotNull('tenant_id')
            ->orderByRaw("case status when 'pending' then 0 when 'changes' then 1 else 2 end")->latest()->limit(200)->get()
            ->map(fn (Course $c) => $this->row($c));
    }

    /** PATCH /super/approvals/{course} — approve, ask for changes or reject. */
    public function decide(Request $request, Course $course)
    {
        abort_unless($course->tenant_id, 404);
        $data = $request->validate(['status' => ['required', Rule::in(['approved', 'changes', 'rejected'])], 'note' => ['nullable', 'string', 'max:500']]);
        $course->update(['status' => $data['status'] === 'approved' ? 'published' : $data['status'], 'review_note' => $data['note'] ?? null]);
        if ($data['status'] === 'approved') {
            // Switch it on for the institution that made it.
            $course->tenants()->syncWithoutDetaching([$course->tenant_id => ['enabled' => true]]);
        }

        return $this->row($course->load(['items', 'lessons', 'madrasa']));
    }

    /** POST /super/courses/{course}/logo and /admin/courses/{course}/logo (own courses only). */
    public function logo(Request $request, Course $course)
    {
        $user = $request->user();
        abort_unless($user->hasRole('super') || ($course->tenant_id && $course->tenant_id === $user->tenant_id), 403);
        $request->validate(['logo' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048', 'dimensions:min_width=128,min_height=128']]);
        if ($course->logo_url && str_contains($course->logo_url, '/storage/')) {
            Storage::disk('public')->delete(str_replace(Storage::disk('public')->url(''), '', $course->logo_url));
        }
        $course->update(['logo_url' => Storage::disk('public')->url($request->file('logo')->store("courses/{$course->id}", 'public'))]);

        return ['logo_url' => $course->logo_url];
    }

    /** The course thumbnail (picture on the course card), for super admin and the institution that owns the course. */
    public function thumbnail(Request $request, Course $course)
    {
        $user = $request->user();
        abort_unless($user->hasRole('super') || ($course->tenant_id && $course->tenant_id === $user->tenant_id), 403);
        $request->validate(['thumbnail' => ['nullable', 'image', 'mimes:png,jpg,jpeg,webp', 'max:4096'], 'remove' => ['sometimes', 'boolean']]);
        $course->thumbnail_path && Storage::disk('public')->delete($course->thumbnail_path);
        $course->update(['thumbnail_path' => $request->hasFile('thumbnail') ? $request->file('thumbnail')->store("courses/{$course->id}", 'public') : null]);

        return ['thumbnail_url' => $course->thumbnail_path ? Storage::disk('public')->url($course->thumbnail_path) : null];
    }

    private function row(Course $c): array
    {
        $status = ['pending' => 'waiting', 'published' => 'approved'][$c->status] ?? $c->status;

        return [
            'id' => $c->id,
            'title' => $c->title,
            'category' => $c->category,
            'madrasa' => $c->madrasa?->name ?? 'Noon Learn',
            'when' => $c->created_at?->diffForHumans() ?? '',
            'tags' => array_values(array_filter([$c->category, $c->lessons->count().' lessons', $c->level, $c->visibility === 'madrasa' ? 'My institution only' : 'All Noon Learn'])),
            'status' => $status,
            'logo_url' => $c->logo_url,
            'note' => $c->review_note,
        ];
    }
}
