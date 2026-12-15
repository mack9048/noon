<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Rules\StrongPassword;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

/**
 * Staff set a new password for someone who forgot theirs.
 * Institution admins: people in their own institution. Super admins: anyone except another super admin.
 * The person is signed out everywhere and every change is logged.
 */
class PasswordAdminController extends Controller
{
    /** Admin: the people of my institution, for the People screen. */
    public function people(Request $request)
    {
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
            'role' => ['nullable', 'in:admin,teacher,student,parent'],
            'group' => ['nullable', 'in:staff,students'],
        ]);
        // Parents sign in with their child's login, so they are not listed on their own.
        $roles = ['staff' => ['admin', 'teacher'], 'students' => ['student']][$data['group'] ?? ''] ?? null;

        return User::query()->with('parent')->where('tenant_id', $request->user()->tenant_id)
            ->when(! ($data['role'] ?? null), fn ($q) => $q->where('role', '!=', 'parent'))
            ->when($roles, fn ($q, $r) => $q->whereIn('role', $r))
            ->when($data['role'] ?? null, fn ($q, $r) => $q->where('role', $r))
            ->when($data['q'] ?? null, fn ($q, $s) => $q->where(fn ($w) => $w
                ->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")
                ->orWhere('admission_no', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%")))
            ->orderByRaw("CASE role WHEN 'admin' THEN 1 WHEN 'teacher' THEN 2 WHEN 'parent' THEN 3 ELSE 4 END")->orderBy('name')
            ->limit(300)->get()
            ->map(fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'role' => $u->role, 'photo_url' => $u->photoUrl(),
                'login' => $u->email ?? $u->admission_no ?? $u->phone,
                'email' => $u->email, 'phone' => $u->phone, 'admission_no' => $u->admission_no,
                'tenant_id' => $u->tenant_id, 'blocked' => (bool) $u->blocked,
                'parent' => $u->role === 'student' && $u->parent ? ['name' => $u->parent->name, 'phone' => $u->parent->phone] : null,
            ]);
    }

    public function adminSet(Request $request, User $user)
    {
        abort_unless($user->tenant_id && $user->tenant_id === $request->user()->tenant_id, 404);
        abort_if($user->role === 'super', 403);

        return $this->set($request, $user);
    }

    public function superSet(Request $request, User $user)
    {
        abort_if($user->role === 'super' && $user->id !== $request->user()->id, 403, 'You cannot change another super admin\'s password.');

        return $this->set($request, $user);
    }

    private function set(Request $request, User $user)
    {
        $data = $request->validate(['password' => ['required', 'string', 'max:255', new StrongPassword]]);
        $user->forceFill(['password' => $data['password']])->save();
        $user->tokens()->delete();
        Log::warning('Password set by staff', ['by' => $request->user()->id, 'by_role' => $request->user()->role, 'user_id' => $user->id, 'ip' => $request->ip()]);

        return ['message' => "New password saved for {$user->name}."];
    }
}
