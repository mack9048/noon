<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Batch;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;

/**
 * Simple polling chat. For real-time delivery add Laravel Reverb (websockets)
 * and broadcast a MessageSent event from send() — see README.
 */
class ChatController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();

        return $user->conversations()
            ->with(['latestMessage.user', 'users:id,name,role,photo_path'])
            ->get()
            ->sortByDesc(fn ($c) => $c->latestMessage?->id)
            ->values()
            ->map(function (Conversation $c) use ($user) {
                $other = $c->users->firstWhere('id', '!=', $user->id);
                $last = $c->latestMessage;

                return [
                    'id' => $c->id,
                    'kind' => $c->kind,
                    'title' => $c->title ?? $other?->name ?? 'Chat',
                    'role_label' => match ($c->kind) {
                        'group' => 'Group',
                        'office' => 'Admin',
                        default => ucfirst($other?->role ?? 'user'),
                    },
                    'photo_url' => $c->kind === 'group' ? null : $other?->photoUrl(),
                    'last_message' => $last ? ($c->kind === 'group' ? $last->user->name.': ' : '').$last->body : '',
                    'last_at' => $last?->created_at?->isToday() ? $last->created_at->format('g:i A') : $last?->created_at?->format('D'),
                    'unread' => Message::where('conversation_id', $c->id)
                        ->where('id', '>', $c->pivot->last_read_message_id ?? 0)
                        ->where('user_id', '!=', $user->id)->count(),
                ];
            });
    }

    public function messages(Request $request, Conversation $conversation)
    {
        $user = $request->user();
        abort_unless($conversation->users()->whereKey($user->id)->exists(), 404);

        $messages = $conversation->messages()->with('user:id,name')
            ->when($request->query('after'), fn ($q, $after) => $q->where('id', '>', $after))
            ->orderBy('id')->limit(200)->get();

        if ($last = $messages->last()) {
            $conversation->users()->updateExistingPivot($user->id, ['last_read_message_id' => $last->id]);
        }

        return $messages->map(fn (Message $m) => $this->shape($m, $user->id));
    }

    public function send(Request $request, Conversation $conversation)
    {
        $user = $request->user();
        abort_unless($conversation->users()->whereKey($user->id)->exists(), 404);
        $data = $request->validate([
            'kind' => ['required', 'in:text,voice,file,image'],
            'body' => ['required_without:file', 'nullable', 'string', 'max:4000'],
            // Files are served from public storage: only safe media and documents.
            'file' => ['nullable', 'file', 'max:20480', 'mimes:jpg,jpeg,png,webp,gif,pdf,mp3,m4a,aac,ogg,oga,wav,webm,mp4,mov'],
        ]);
        $path = $request->hasFile('file') ? $request->file('file')->store("chat/{$conversation->id}", 'public') : null;
        $message = $conversation->messages()->create([
            'user_id' => $user->id,
            'kind' => $data['kind'],
            'body' => $data['body'] ?? $request->file('file')?->getClientOriginalName() ?? '',
            'file_path' => $path,
        ]);
        $conversation->touch();

        return $this->shape($message->load('user:id,name'), $user->id);
    }

    private function shape(Message $m, int $me): array
    {
        return [
            'id' => $m->id,
            'conversation_id' => $m->conversation_id,
            'mine' => $m->user_id === $me,
            'sender_name' => $m->user->name,
            'kind' => $m->kind,
            'body' => $m->body,
            'file_url' => $m->file_path ? Storage::disk('public')->url($m->file_path) : null,
            'created_at' => $m->created_at->format('g:i A'),
        ];
    }

    /** Batches this person belongs to: all for admins, the ones they teach for teachers, their own for students. */
    private function myBatches(User $user): Collection
    {
        if (! $user->tenant_id) {
            return collect();
        }
        if ($user->role === 'admin') {
            return Batch::orderBy('name')->get();
        }
        if ($user->role === 'teacher') {
            return Batch::orderBy('name')->get()->filter(fn (Batch $b) => in_array($user->id, $this->teacherIds($b), true))->values();
        }

        return $user->batches()->orderBy('name')->get();
    }

    private function teacherIds(Batch $b): array
    {
        return collect([$b->class_teacher_id])->merge(array_values($b->subject_teachers ?? []))
            ->filter()->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    /** People this person may message (same institution only). */
    private function people(User $user): Collection
    {
        if (! $user->tenant_id) {
            return collect();
        }
        $base = fn () => User::where('tenant_id', $user->tenant_id)->where('blocked', false)->whereKeyNot($user->id);
        $batches = $this->myBatches($user);
        if ($user->role === 'admin') {
            $people = $base()->whereIn('role', ['admin', 'teacher', 'student'])->get();
        } elseif ($user->role === 'teacher') {
            $studentIds = $batches->isEmpty() ? [] : \DB::table('batch_user')->whereIn('batch_id', $batches->pluck('id'))->pluck('user_id')->all();
            $people = $base()->where(fn ($q) => $q->whereIn('role', ['admin', 'teacher'])
                ->orWhere(fn ($q) => $q->where('role', 'student')->whereIn('id', $studentIds)))->get();
        } else {
            $teacherIds = $batches->flatMap(fn (Batch $b) => $this->teacherIds($b))->unique()->all();
            $people = $base()->where(fn ($q) => $q->where('role', 'admin')
                ->orWhere(fn ($q) => $q->where('role', 'teacher')->whereIn('id', $teacherIds)))->get();
        }

        return $people->sortBy([['role', 'asc'], ['name', 'asc']])->values();
    }

    /** GET /chat/contacts: who I can start a chat with, and my class groups. */
    public function contacts(Request $request)
    {
        $user = $request->user();

        return [
            'people' => $this->people($user)->map(fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'role' => $u->role, 'photo_url' => $u->photoUrl(),
                'label' => match ($u->role) {
                    'admin' => 'Office', 'teacher' => 'Teacher', default => 'Student'
                },
            ])->values(),
            'groups' => $this->myBatches($user)->map(fn (Batch $b) => ['batch_id' => $b->id, 'name' => $b->name])->values(),
        ];
    }

    /** POST /conversations {user_id} or {batch_id}: open (or create) a chat and return its id. */
    public function start(Request $request)
    {
        $user = $request->user();
        $data = $request->validate([
            'user_id' => ['required_without:batch_id', 'nullable', 'integer'],
            'batch_id' => ['required_without:user_id', 'nullable', 'integer'],
        ]);

        if (! empty($data['batch_id'])) {
            $batch = $this->myBatches($user)->firstWhere('id', (int) $data['batch_id']);
            abort_unless($batch, 404);
            $chat = Conversation::firstOrCreate(['batch_id' => $batch->id, 'kind' => 'group'], ['title' => $batch->name]);
            if ($chat->title !== $batch->name) {
                $chat->update(['title' => $batch->name]);
            }
            $members = collect($batch->students()->pluck('users.id'))->merge($this->teacherIds($batch))->push($user->id)
                ->map(fn ($id) => (int) $id)->unique()->values();
            $chat->users()->syncWithoutDetaching($members->all());

            return ['id' => $chat->id];
        }

        $other = $this->people($user)->firstWhere('id', (int) $data['user_id']);
        abort_unless($other, 404);
        $chat = $user->conversations()->where('kind', '!=', 'group')
            ->whereHas('users', fn ($q) => $q->whereKey($other->id))->first();
        if (! $chat) {
            $chat = Conversation::create(['kind' => 'direct']);
            $chat->users()->attach([$user->id, $other->id]);
        }

        return ['id' => $chat->id];
    }
}
