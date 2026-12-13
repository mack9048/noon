<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StudyTool;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;

/** Charts · Adkar · Slides · Forms · Audio books · Activities (HTML tools like a writing board or pick wheel) */
class StudyToolController extends Controller
{
    public function index(Request $request)
    {
        $data = $request->validate(['type' => ['required', 'in:chart,adkar,slide,form,audio,activity']]);
        $boardId = $request->user()?->board_id;

        return StudyTool::where('type', $data['type'])
            ->where('status', 'live')
            ->when($boardId, fn ($q) => $q->where(fn ($w) => $w->whereNull('board_id')->orWhere('board_id', $boardId)))
            ->orderByDesc('is_new')->latest()
            ->get();
    }

    public function open(Request $request, StudyTool $tool)
    {
        abort_unless($tool->status === 'live' || $request->user()->hasRole('super'), 404);
        $tool->increment('views');
        if ($tool->type === 'activity') {
            // HTML activities run inside a sandbox, from a short-lived signed link.
            return ['file_url' => rtrim(config('app.url'), '/').URL::temporarySignedRoute('study-tools.html', now()->addHours(3), ['id' => $tool->id], absolute: false), 'html' => true];
        }

        return ['file_url' => $tool->file_url];
    }

    /** The activity's HTML (signed link only), locked in a sandbox like the HTML games. */
    public function html(int $id)
    {
        $tool = StudyTool::where('type', 'activity')->findOrFail($id);
        abort_unless($tool->file_path && Storage::disk('local')->exists($tool->file_path), 404);

        return response(Storage::disk('local')->get($tool->file_path), 200, [
            'Content-Type' => 'text/html; charset=utf-8',
            'Content-Security-Policy' => 'sandbox allow-scripts allow-pointer-lock allow-modals allow-forms',
            'X-Content-Type-Options' => 'nosniff',
            'Referrer-Policy' => 'no-referrer',
            'Cache-Control' => 'private, max-age=600',
        ]);
    }

    private function storeFile(Request $request, string $type): string
    {
        return $type === 'activity'
            ? $request->file('file')->storeAs('study-html', bin2hex(random_bytes(10)).'.html', 'local')
            : $request->file('file')->store('study-tools', 'public');
    }

    private function dropFile(StudyTool $tool): void
    {
        if ($tool->file_path) {
            Storage::disk($tool->type === 'activity' ? 'local' : 'public')->delete($tool->file_path);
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

        return $request->validate([
            'type' => [$req, 'in:chart,adkar,slide,form,audio,activity'],
            'title' => [$req, 'string', 'max:200'],
            'author' => ['nullable', 'string', 'max:80'],
            'is_new' => ['sometimes', 'boolean'],
            'status' => ['sometimes', 'in:draft,live'],
            'board_id' => ['nullable', 'exists:boards,id'],
            // Audio books take an audio file (up to 100 MB); the others a PDF or picture.
            'file' => match ($request->input('type', $request->route('tool')?->type)) {
                'audio' => ['nullable', 'file', 'max:102400', 'extensions:mp3,m4a,aac,ogg,wav,opus'],
                'activity' => ['nullable', 'file', 'max:5120', 'extensions:html,htm'],
                default => ['nullable', 'file', 'max:20480', 'mimes:pdf,jpg,jpeg,png'],
            },
        ]);
    }
}
