<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StudyTool;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

/** Study tools: Charts · Adkar · Audio books · Activities, plus any kind the super admin invents. A tool can be an HTML page (writing board, pick wheel…). */
class StudyToolController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate(['type' => ['required', 'regex:/^[a-z0-9-]{2,30}$/']]);
        $boardId = $request->user()?->board_id;

        return StudyTool::where('type', $data['type'])
            ->where('status', 'live')
            ->forClassesOf($request->user())
            ->when($boardId, fn ($q) => $q->where(fn ($w) => $w->whereNull('board_id')->orWhere('board_id', $boardId)))
            ->orderByDesc('is_new')->latest()
            ->get();
    }

    public function open(Request $request, StudyTool $tool)
    {
        abort_unless($tool->status === 'live' || $request->user()->hasRole('super'), 404);
        $tool->increment('views');
        if ($tool->isHtml()) {
            // HTML activities run inside a sandbox, from a short-lived signed link.
            return ['file_url' => rtrim(config('app.url'), '/').URL::temporarySignedRoute('study-tools.html', now()->addHours(3), ['id' => $tool->id], absolute: false), 'html' => true];
        }

        return ['file_url' => $tool->file_url];
    }

    /** The activity's HTML (signed link only), locked in a sandbox like the HTML games. */
    public function html(int $id)
    {
        $tool = StudyTool::findOrFail($id);
        abort_unless($tool->isHtml() && Storage::disk('local')->exists($tool->file_path), 404);

        return response(Storage::disk('local')->get($tool->file_path), 200, [
            'Content-Type' => 'text/html; charset=utf-8',
            'Content-Security-Policy' => 'sandbox allow-scripts allow-pointer-lock allow-modals allow-forms',
            'X-Content-Type-Options' => 'nosniff',
            'Referrer-Policy' => 'no-referrer',
            'Cache-Control' => 'private, max-age=600',
        ]);
    }

    /** Kinds of study tool beyond the built-in ones, for the student's Study tools list. */
    public function types()
    {
        $builtIn = ['chart', 'adkar', 'audio', 'activity'];

        return StudyTool::where('status', 'live')->forClassesOf(request()->user())->whereNotIn('type', $builtIn)->selectRaw('type, count(*) as count')->groupBy('type')->get()
            ->map(fn ($r) => ['type' => $r->type, 'label' => ucwords(str_replace('-', ' ', $r->type)), 'count' => (int) $r->count])->values();
    }

    private function storeFile(Request $request, string $type): string
    {
        $html = $type === 'activity' || in_array(strtolower($request->file('file')->getClientOriginalExtension()), ['html', 'htm'], true);

        return $html
            ? $request->file('file')->storeAs('study-html', bin2hex(random_bytes(10)).'.html', 'local')
            : $request->file('file')->store('study-tools', 'public');
    }

    private function dropFile(StudyTool $tool): void
    {
        if ($tool->file_path) {
            Storage::disk($tool->isHtml() ? 'local' : 'public')->delete($tool->file_path);
        }
    }

    /* ---------- Super admin CRUD ---------- */

    public function superIndex(Request $request)
    {
        return $request->boolean('deleted') ? StudyTool::onlyTrashed()->latest('deleted_at')->get() : StudyTool::latest()->get();
    }

    public function restore(int $id)
    {
        $tool = StudyTool::onlyTrashed()->findOrFail($id);
        $tool->restore();

        return $tool;
    }

    public function forceDelete(int $id)
    {
        $tool = StudyTool::onlyTrashed()->findOrFail($id);
        $this->dropFile($tool);
        $tool->forceDelete();

        return response()->noContent();
    }

    public function store(Request $request)
    {
        $data = $this->validated($request);
        if ($request->hasFile('file')) {
            $data['file_path'] = $this->storeFile($request, $data['type']);
        }
        unset($data['file']);

        return StudyTool::create($data);
    }

    // Accepts PUT (JSON) or POST with _method=PUT (multipart, for file replace)
    public function update(Request $request, StudyTool $tool)
    {
        $data = $this->validated($request, partial: true);
        if ($request->hasFile('file')) {
            $this->dropFile($tool);
            $data['file_path'] = $this->storeFile($request, $data['type'] ?? $tool->type);
        }
        unset($data['file']);
        $tool->update($data);

        return $tool->fresh();
    }

    public function destroy(StudyTool $tool)
    {
        // Goes to the bin; the file stays until it is deleted for good.
        $tool->delete();

        return response()->noContent();
    }

    private function validated(Request $request, bool $partial = false): array
    {
        $req = $partial ? 'sometimes' : 'required';
        $classes = $request->has('course_ids') ? ['course_ids' => StudyTool::courseIdsFrom($request)] : [];

        return $classes + $request->validate([
            'type' => [$req, 'regex:/^[a-z0-9-]{2,30}$/'],
            'title' => [$req, 'string', 'max:200'],
            'author' => ['nullable', 'string', 'max:80'],
            'is_new' => ['sometimes', 'boolean'],
            'status' => ['sometimes', 'in:draft,live'],
            'board_id' => ['nullable', 'exists:boards,id'],
            // Audio books take an audio file (up to 100 MB); the others a PDF or picture.
            'file' => match ($request->input('type', $request->route('tool')?->type)) {
                'audio' => ['nullable', 'file', 'max:102400', 'extensions:mp3,m4a,aac,ogg,wav,opus'],
                'activity' => ['nullable', 'file', 'max:5120', 'extensions:html,htm'],
                default => ['nullable', 'file', 'max:20480', 'extensions:pdf,jpg,jpeg,png,html,htm'],
            },
        ]);
    }
}
