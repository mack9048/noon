<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Board;
use App\Models\Course;
use App\Models\Lead;
use App\Models\SchoolClass;
use App\Models\Tenant;
use App\Models\User;
use App\Rules\PersonName;
use App\Rules\PhoneNumber;
use App\Rules\StrongPassword;
use App\Services\Auth\OtpService;
use App\Support\Phone;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    public function __construct(private OtpService $otp) {}

    /**
     * Institution users log in with email, phone or admission number + password.
     * Admission numbers repeat across institutions: if more than one account matches,
     * the app is asked to send the institution code too (409 tenant_required).
     */
    public function login(Request $request)
    {
        $data = $request->validate([
            'login' => ['required', 'string', 'max:120'],
            'password' => ['required', 'string', 'max:255'],
            'tenant_code' => ['nullable', 'string', 'max:20'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ]);

        $login = trim($data['login']);
        $query = User::query()->with('tenant');
        if (str_contains($login, '@')) {
            $query->where('email', strtolower($login));
        } elseif (Phone::looksLikePhone($login)) {
            $query->where(fn ($q) => $q->where('phone', Phone::normalize($login))->orWhere('admission_no', $login));
        } else {
            $query->where('admission_no', $login);
        }
        if (! empty($data['tenant_code'])) {
            $query->whereHas('tenant', fn ($t) => $t->where('code', strtoupper($data['tenant_code'])));
        }

        $matches = $query->get()->filter(fn (User $u) => Hash::check($data['password'], $u->password))->values();

        return $this->signIn($matches, 'login', 'These details do not match our records.', $data['device_name'] ?? 'app');
    }

    /** Sends a 6-digit SMS code if the number has an account. The reply is the same either way. */
    public function otpRequest(Request $request)
    {
        $data = $request->validate(['phone' => ['required', 'string', 'max:30']]);
        $phone = Phone::normalize($data['phone']);
        if ($phone && User::where('phone', $phone)->exists()) {
            $this->otp->issue($phone, 'login');
        }

        return [
            'message' => 'If this number is registered, a code has been sent.',
            'expires_in' => (int) config('noon.otp.ttl_minutes') * 60,
            'resend_after' => (int) config('noon.otp.resend_after_seconds'),
        ];
    }

    public function otpVerify(Request $request)
    {
        $data = $request->validate([
            'phone' => ['required', 'string', 'max:30'],
            'otp' => ['required', 'digits:6'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ]);
        $phone = (string) Phone::normalize($data['phone']);
        $this->otp->verify($phone, $data['otp'], 'login');

        $user = User::with('tenant')->where('phone', $phone)->first();
        $user?->forceFill(['phone_verified_at' => $user->phone_verified_at ?? now()])->save();

        return $this->signIn(collect(array_filter([$user])), 'phone', 'No account found for this number.', $data['device_name'] ?? 'app');
    }

    /**
     * Forgot password, step 1: sends a 6-digit code to the account's registered
     * email (login contains "@") or by SMS to its mobile number.
     * The reply is the same whether or not the account exists.
     */
    public function passwordForgot(Request $request)
    {
        $data = $request->validate([
            'login' => ['required_without:phone', 'nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'], // older app versions
        ]);
        $login = trim((string) ($data['login'] ?? $data['phone']));

        if (str_contains($login, '@')) {
            $email = strtolower($login);
            $user = User::where('email', $email)->first();
            if ($user) {
                $this->otp->issue($this->mailKey($email), 'reset', function (string $code) use ($user, $email) {
                    Mail::raw(
                        "Assalamu alaikum {$user->name},\n\nYour Noon Learn password reset code is: {$code}\n\n"
                        .'It expires in '.config('noon.otp.ttl_minutes')." minutes. If you did not ask for this, you can ignore this email.\n\nNoon Learn",
                        fn ($m) => $m->to($email)->subject("Your Noon Learn reset code: {$code}")
                    );
                });
            }
            $message = 'If this email is registered, a code has been sent to it.';
        } else {
            $phone = Phone::normalize($login);
            if ($phone && User::where('phone', $phone)->exists()) {
                $this->otp->issue($phone, 'reset');
            }
            $message = 'If this number is registered, a code has been sent.';
        }

        return [
            'message' => $message,
            'expires_in' => (int) config('noon.otp.ttl_minutes') * 60,
            'resend_after' => (int) config('noon.otp.resend_after_seconds'),
        ];
    }

    /** Forgot password, step 2: checks the code and sets the new password. */
    public function passwordReset(Request $request)
    {
        $data = $request->validate([
            'login' => ['required_without:phone', 'nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:30'],
            'otp' => ['required', 'digits:6'],
            'password' => ['required', 'string', 'max:255', new StrongPassword],
        ]);
        $login = trim((string) ($data['login'] ?? $data['phone']));

        if (str_contains($login, '@')) {
            $email = strtolower($login);
            $this->otp->verify($this->mailKey($email), $data['otp'], 'reset');
            $users = User::where('email', $email)->get();
        } else {
            $phone = (string) Phone::normalize($login);
            $this->otp->verify($phone, $data['otp'], 'reset');
            $users = User::where('phone', $phone)->get();
        }
        if ($users->isEmpty()) {
            throw ValidationException::withMessages(['login' => ['No account found.']]);
        }
        foreach ($users as $user) {
            $user->forceFill(['password' => $data['password']])->save();
            $user->tokens()->delete(); // sign out everywhere
        }

        return ['message' => 'Your password has been changed. Please log in.'];
    }

    /** Signed-in users change their own password. */
    public function changePassword(Request $request)
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'max:255', new StrongPassword, 'different:current_password'],
        ]);
        $user = $request->user();
        if (! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages(['current_password' => ['Your current password is not correct.']]);
        }
        $user->forceFill(['password' => $data['password']])->save();
        // Keep this device signed in, sign out the others
        $current = $user->currentAccessToken();
        $user->tokens()->when($current instanceof PersonalAccessToken, fn ($q) => $q->whereKeyNot($current->getKey()))->delete();

        return ['message' => 'Password changed.'];
    }

    /** The signed-in person deletes their own account (App Store / Play rule). Soft delete: signed out everywhere, records kept. */
    public function deleteAccount(Request $request)
    {
        $data = $request->validate(['password' => ['nullable', 'string']]);
        $user = $request->user();
        if ($user->hasRole('super')) {
            throw ValidationException::withMessages(['account' => ['The super admin account cannot be deleted here.']]);
        }
        // Guests have no password; everyone else confirms with it.
        if ($user->role !== 'guest' && ! Hash::check($data['password'] ?? '', $user->password)) {
            throw ValidationException::withMessages(['password' => ['Your password is not correct.']]);
        }
        if ($user->role === 'admin' && ! User::where('tenant_id', $user->tenant_id)->where('role', 'admin')->whereKeyNot($user->id)->exists()) {
            throw ValidationException::withMessages(['account' => ['You are the only admin of this institution. Add another admin first, or ask Noon Learn to close the institution.']]);
        }
        $user->tokens()->delete();
        $user->delete();

        return ['message' => 'Your account has been deleted.'];
    }

    /** Short key for email codes (the codes table keeps 20 characters). */
    private function mailKey(string $email): string
    {
        return 'm:'.substr(hash('sha256', $email), 0, 18);
    }

    /**
     * Guest sign-up: pick board/class and/or Noon Courses, no institution needed.
     * If the parent phone already has an account, the owner must prove it with an
     * SMS code first (we send one and answer 409 otp_required).
     */
    public function guest(Request $request)
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:80', new PersonName],
            'age' => ['nullable', 'integer', 'between:3,99'],
            'parent_phone' => ['nullable', 'string', 'max:30', new PhoneNumber],
            'otp' => ['nullable', 'digits:6'],
            // The number already has an account: add this child as a brother / sister instead of logging in to it.
            'sibling' => ['sometimes', 'boolean'],
            'board_id' => ['nullable', 'exists:boards,id'],
            'class_id' => ['nullable', 'exists:school_classes,id'],
            'course_ids' => ['array'],
            'course_ids.*' => ['integer', 'exists:courses,id'],
            'device_name' => ['nullable', 'string', 'max:60'],
        ]);
        $phone = Phone::normalize($data['parent_phone'] ?? null);
        $existing = $phone ? User::where('phone', $phone)->first() : null;

        if ($existing) {
            if (empty($data['otp'])) {
                try {
                    $this->otp->issue($phone, 'guest');
                } catch (ValidationException) {
                    // A code was sent moments ago; the app can still use it.
                }

                return response()->json([
                    'message' => 'This number already has an account. Enter the code we sent by SMS.',
                    'code' => 'otp_required',
                ], 409);
            }
            $this->otp->verify($phone, $data['otp'], 'guest');
            $existing->forceFill(['phone_verified_at' => $existing->phone_verified_at ?? now()])->save();
            if ($request->boolean('sibling')) {
                $child = self::addSibling($existing, $data['name'], $data['age'] ?? null);

                return $this->signIn(collect([$child->load('tenant')]), 'parent_phone', 'Could not sign in.', $data['device_name'] ?? 'app');
            }
        }

        // A verified returning guest keeps their progress; an institution account just signs in.
        $user = $existing ?? new User(['role' => 'guest', 'password' => Str::random(40), 'phone' => $phone]);
        if ($user->role === 'guest') {
            $user->fill([
                'name' => $data['name'],
                'age' => $data['age'] ?? null,
                // A returning guest keeps the board / syllabus / class they picked before.
                'board_id' => $data['board_id'] ?? $user->board_id,
                'class_id' => $data['class_id'] ?? $user->class_id,
                // The class belongs to one syllabus (General / English Medium).
                'syllabus' => isset($data['class_id']) ? SchoolClass::find($data['class_id'])?->syllabus : $user->syllabus,
            ])->save();

            $courses = Course::whereIn('id', $data['course_ids'] ?? [])->where('status', 'published')->get();
            foreach ($courses as $course) {
                $user->courses()->syncWithoutDetaching([
                    $course->id => ['trial_ends_at' => $course->is_free ? null : now()->addDays(max(0, (int) ($course->trial_days ?? 7)))],
                ]);
            }
        }

        return $this->signIn(collect([$user->load('tenant')]), 'parent_phone', 'Could not sign in.', $data['device_name'] ?? 'app');
    }

    /** Public: institutions to pick from when joining (names only; codes stay private). */
    public function institutions(Request $request)
    {
        $q = trim((string) $request->query('q', ''));

        return Tenant::where('active', true)
            ->when($q !== '', fn ($w) => $w->where(fn ($x) => $x->where('name', 'like', '%'.addcslashes($q, '%_').'%')->orWhere('code', strtoupper($q))))
            ->orderBy('name')->limit(30)->get()
            ->map(fn (Tenant $t) => ['id' => $t->id, 'name' => $t->name, 'place' => $t->address ? Str::limit(trim(collect(explode(',', $t->address))->last()), 40) : null, 'logo_url' => $t->logo_url]);
    }

    /**
     * A guest joins an institution, or a student moves to another one (Settings → Change institution).
     * With the right code they join straight away. Picking an institution from the list (no code)
     * sends a join request the office approves.
     */
    public function joinTenant(Request $request)
    {
        $data = $request->validate(['code' => ['required_without:tenant_id', 'nullable', 'string', 'max:120'], 'tenant_id' => ['nullable', 'integer']]);
        $user = $request->user();
        abort_unless(in_array($user->role, ['guest', 'student'], true), 422, 'Only learner accounts can join or change an institution.');

        if (! empty($data['code'])) {
            $typed = trim($data['code']);
            $tenant = Tenant::where('code', strtoupper($typed))->where('active', true)->first();
            if ($tenant) {
                abort_if($tenant->id === $user->tenant_id, 422, 'You are already in this institution.');
                self::moveToTenant($user, $tenant->id);

                return $user->fresh()->load('tenant')->toApp();
            }
            // The full name of an institution (not its code): send a request instead.
            $byName = Tenant::where('active', true)->whereRaw('lower(name) = ?', [mb_strtolower($typed)])->first();
            if (! $byName) {
                throw ValidationException::withMessages(['code' => 'We could not find this institution. Check the code, or pick your institution from the list.']);
            }
            $data['tenant_id'] = $byName->id;
        }

        $tenant = Tenant::where('active', true)->find($data['tenant_id']);
        abort_unless($tenant, 422, 'This institution is not available.');
        abort_if($tenant->id === $user->tenant_id, 422, 'You are already in this institution.');
        $lead = Lead::withoutGlobalScopes()->where('tenant_id', $tenant->id)->where('user_id', $user->id)
            ->whereNotIn('status', ['admitted', 'lost'])->first();
        if (! $lead) {
            $lead = new Lead([
                'tenant_id' => $tenant->id, 'user_id' => $user->id, 'student_name' => Str::limit($user->name, 78, ''),
                'parent_name' => null, 'phone' => (string) ($user->phone ?? ''), 'email' => $user->email,
                'source' => 'app', 'status' => 'new',
            ]);
            $lead->addNote('Asked to join from the Noon app. Approve to add this account as a student.', $user->name);
            $lead->save();
        }

        return response()->json(['requested' => true, 'institution' => $tenant->name], 202);
    }

    /** Make a learner a student of another institution: they leave the old institution's batches; courses and progress stay. */
    public static function moveToTenant(User $user, int $tenantId): void
    {
        if ($user->tenant_id && $user->tenant_id !== $tenantId) {
            $user->batches()->detach();
        }
        $user->forceFill(['tenant_id' => $tenantId, 'role' => 'student'])->save();
    }

    /** A new guest child in the same family as $member (the number / email stays on the first account). */
    public static function addSibling(User $member, string $name, ?int $age): User
    {
        $count = $member->family()->count();
        abort_if($count >= 12, 422, 'This family already has 12 children.');
        $child = new User(['role' => 'guest', 'name' => $name, 'age' => $age, 'password' => Str::random(40)]);
        $child->family_id = $member->family_id ?? $member->id;
        $child->save();
        if (! $member->family_id && in_array($member->role, ['guest', 'student'], true)) {
            $member->forceFill(['family_id' => $member->id])->save();
        }

        return $child;
    }

    /** The old child's sign-in on this device ends when the device switches to a sibling. */
    private static function dropToken(User $u): void
    {
        $t = $u->currentAccessToken();
        if ($t instanceof PersonalAccessToken) {
            $t->delete();
        }
    }

    /** GET /auth/family — this child and their brothers and sisters, to switch between. */
    public function family(Request $request)
    {
        $me = $request->user();
        abort_unless(in_array($me->role, ['guest', 'student'], true), 403);

        return $me->family()->map(fn (User $u) => [
            'id' => $u->id, 'name' => $u->name, 'role' => $u->role, 'institution' => $u->tenant?->name,
            'photo_url' => $u->photoUrl(), 'current' => $u->id === $me->id,
        ])->values();
    }

    /** POST /auth/family/{id}/switch — open a brother's or sister's account on this device. */
    public function familySwitch(Request $request, int $id)
    {
        $me = $request->user();
        abort_unless(in_array($me->role, ['guest', 'student'], true), 403);
        $to = $me->family()->firstWhere('id', $id);
        abort_unless($to, 404, 'This child is not in your family.');
        self::dropToken($me);

        return $this->signIn(collect([$to]), 'id', 'Could not switch.', 'app');
    }

    /** POST /auth/family — add another child (a guest learner) to this family and open their account. */
    public function familyAdd(Request $request)
    {
        $me = $request->user();
        abort_unless(in_array($me->role, ['guest', 'student'], true), 403);
        $data = $request->validate(['name' => ['required', 'string', 'min:2', 'max:80', new PersonName], 'age' => ['nullable', 'integer', 'between:3,99']]);
        $child = self::addSibling($me, $data['name'], $data['age'] ?? null);
        self::dropToken($me);

        return $this->signIn(collect([$child->load('tenant')]), 'name', 'Could not add the child.', 'app');
    }

    /** POST /auth/photo — anyone sets (or removes, remove=1) their own profile picture. */
    public function photo(Request $request)
    {
        $request->validate(['photo' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:4096'], 'remove' => ['nullable', 'boolean']]);
        abort_unless($request->hasFile('photo') || $request->boolean('remove'), 422, 'Choose a photo.');
        $u = $request->user();
        $u->photo_path && Storage::disk('public')->delete($u->photo_path);
        $u->forceFill(['photo_path' => $request->hasFile('photo') ? $request->file('photo')->store('photos/'.($u->tenant_id ?? 'all'), 'public') : null])->save();

        return $u->fresh()->load('tenant')->toApp();
    }

    public function me(Request $request)
    {
        $user = $request->user()->load('tenant');
        $token = $user->currentAccessToken();
        $by = $token && str_starts_with((string) $token->name, ImpersonationController::PREFIX)
            ? User::find((int) substr($token->name, strlen(ImpersonationController::PREFIX)))?->name
            : null;

        return $user->toApp() + ($by ? ['impersonated_by' => $by] : []);
    }

    /** The learner's Madrasa Support choice: board and syllabus (chosen once, can be changed), and class. */
    public function updateLearning(Request $request)
    {
        // Older app builds send medium ml|en instead of the syllabus.
        if ($request->has('medium') && ! $request->has('syllabus')) {
            $request->merge(['syllabus' => ['ml' => 'general', 'en' => 'english'][$request->input('medium')] ?? null]);
        }
        $data = $request->validate([
            'board_id' => ['nullable', 'exists:boards,id'],
            'syllabus' => ['nullable', 'in:'.implode(',', array_keys(Board::SYLLABI))],
            'class_id' => ['nullable', 'exists:school_classes,id'],
        ]);
        $user = $request->user();
        $class = isset($data['class_id']) ? SchoolClass::find($data['class_id']) : null;
        if ($class) {
            // Choosing a class also sets its board and syllabus.
            $data['board_id'] = $class->board_id;
            $data['syllabus'] = $class->syllabus;
        } else {
            // Keep the current class only while it still matches the board and syllabus.
            $board = array_key_exists('board_id', $data) ? $data['board_id'] : $user->board_id;
            $syllabus = array_key_exists('syllabus', $data) ? $data['syllabus'] : $user->syllabus;
            $cur = $user->class_id ? SchoolClass::find($user->class_id) : null;
            if ($cur && ($cur->board_id !== (int) $board || $cur->syllabus !== ($syllabus ?? 'general'))) {
                $data['class_id'] = null;
            }
        }
        $user->update($data);

        return $user->fresh()->load('tenant')->toApp();
    }

    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->noContent();
    }

    /** @param Collection<int, User> $users */
    private function signIn(Collection $users, string $field, string $message, string $device): array|JsonResponse
    {
        if ($users->isEmpty()) {
            throw ValidationException::withMessages([$field => [$message]]);
        }
        if ($users->count() > 1) {
            return response()->json([
                'message' => 'Choose your institution.',
                'code' => 'tenant_required',
                'tenants' => $users->map(fn (User $u) => ['code' => $u->tenant?->code, 'name' => $u->tenant?->name ?? 'Noon Learn'])->values(),
            ], 409);
        }

        /** @var User $user */
        $user = $users->first();
        if ($user->blocked) {
            abort(403, 'This account is blocked. Please contact your institution.');
        }
        if ($user->tenant && ! $user->tenant->active) {
            throw ValidationException::withMessages([$field => ['Your institution account is not active.']]);
        }

        return [
            'token' => $user->createToken($device, [$user->role])->plainTextToken,
            'user' => $user->toApp(),
        ];
    }
}
