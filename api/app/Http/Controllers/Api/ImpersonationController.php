<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

/**
 * Super admin: find any user and sign in as them ("Log in as") for support.
 * The token lasts 2 hours, is named after the super admin who made it,
 * and every use of this endpoint is written to the log.
 */
class ImpersonationController extends Controller
{
    public const PREFIX = 'impersonated-by:';

    public function users(Request $request)
    {
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
            'tenant_id' => ['nullable', 'integer'],
            'role' => ['nullable', 'in:admin,teacher,student,parent,guest'],
            'group' => ['nullable', 'in:staff,students,guests'],
        ]);
        // Parents sign in with their child's login, so they are not listed on their own.
        $roles = ['staff' => ['admin', 'teacher'], 'students' => ['student'], 'guests' => ['guest']][$data['group'] ?? ''] ?? null;

        return User::query()->with(['tenant', 'parent'])
            ->where('role', '!=', 'super')
            ->when(! ($data['role'] ?? null), fn ($q) => $q->where('role', '!=', 'parent'))
            ->when($roles, fn ($q, $r) => $q->whereIn('role', $r))
            ->when($data['tenant_id'] ?? null, fn ($q, $t) => $q->where('tenant_id', $t))
            ->when($data['role'] ?? null, fn ($q, $r) => $q->where('role', $r))
            ->when($data['q'] ?? null, fn ($q, $s) => $q->where(fn ($w) => $w
                ->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")
                ->orWhere('admission_no', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%")))
            ->orderByRaw("CASE role WHEN 'admin' THEN 1 WHEN 'teacher' THEN 2 WHEN 'parent' THEN 3 WHEN 'student' THEN 4 ELSE 5 END")->orderBy('name')
            ->limit(200)->get()
            ->map(fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'role' => $u->role, 'photo_url' => $u->photoUrl(),
                'login' => $u->email ?? $u->admission_no ?? $u->phone,
                'admission_no' => $u->admission_no,
                'tenant_id' => $u->tenant_id, 'tenant_name' => $u->tenant?->name, 'tenant_code' => $u->tenant?->code,
                'blocked' => (bool) $u->blocked, 'phone' => $u->phone, 'age' => $u->age,
                'created_at' => $u->created_at?->toIso8601String(),
                'parent' => $u->role === 'student' && $u->parent ? ['name' => $u->parent->name, 'phone' => $u->parent->phone] : null,
            ]);
    }

    /** Block or unblock any account except a super admin (blocked people cannot log in). */
    public function block(Request $request, User $user)
    {
        abort_if($user->role === 'super', 403, 'You cannot block a super admin.');
        $data = $request->validate(['blocked' => ['required', 'boolean']]);
        $user->forceFill(['blocked' => (bool) $data['blocked']])->save();
        if ($data['blocked']) {
            $user->tokens()->delete();
        }
        Log::warning('Account '.($data['blocked'] ? 'blocked' : 'unblocked').' by super admin', ['by' => $request->user()->id, 'user_id' => $user->id]);

        return ['id' => $user->id, 'blocked' => (bool) $user->blocked];
    }

    /** Remove staff or guest accounts (kept in the trash, never hard-deleted). Never the last admin of an institution. */
    public function destroy(Request $request, User $user)
    {
        abort_if($user->role === 'super', 403, 'You cannot remove a super admin.');
        if ($user->role === 'admin' && $user->tenant_id && User::where('tenant_id', $user->tenant_id)->where('role', 'admin')->count() <= 1) {
            abort(422, 'This is the only admin of the institution. Add another admin first.');
        }
        $user->tokens()->delete();
        $user->delete();
        Log::warning('Account removed by super admin', ['by' => $request->user()->id, 'user_id' => $user->id, 'role' => $user->role]);

        return response()->noContent();
    }

    /** Remove many guest accounts at once. */
    public function destroyGuests(Request $request)
    {
        $data = $request->validate(['ids' => ['required', 'array', 'min:1', 'max:500'], 'ids.*' => ['integer']]);
        $users = User::where('role', 'guest')->whereIn('id', $data['ids'])->get();
        foreach ($users as $u) {
            $u->tokens()->delete();
            $u->delete();
        }
        Log::warning('Guests removed by super admin', ['by' => $request->user()->id, 'count' => $users->count()]);

        return ['removed' => $users->count()];
    }

    public function start(Request $request, User $user)
    {
        $super = $request->user();
        abort_if($user->role === 'super', 422, 'You cannot log in as another super admin.');
        abort_if($user->blocked, 422, 'This account is blocked. Unblock it first.');

        Log::warning('Super admin logged in as a user', [
            'super_id' => $super->id, 'super_email' => $super->email,
            'user_id' => $user->id, 'role' => $user->role, 'tenant_id' => $user->tenant_id, 'ip' => $request->ip(),
        ]);

        return [
            'token' => $user->createToken(self::PREFIX.$super->id, [$user->role], now()->addHours(2))->plainTextToken,
            'user' => $user->load('tenant')->toApp() + ['impersonated_by' => $super->name],
        ];
    }
}
