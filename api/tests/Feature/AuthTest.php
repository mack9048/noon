<?php

namespace Tests\Feature;

use App\Models\Batch;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AuthTest extends TestCase
{
    public function test_login_with_email_phone_or_admission_number(): void
    {
        $t = $this->madrasa();
        $u = $this->member($t, 'student', ['email' => 'ayisha@noon.test', 'phone' => '971501234567', 'admission_no' => 'NM-14']);

        foreach (['AYISHA@noon.test', '+971 50 123 4567', 'NM-14'] as $login) {
            $this->postJson('/api/auth/login', ['login' => $login, 'password' => 'password'])
                ->assertOk()->assertJsonPath('user.id', $u->id)->assertJsonPath('user.tenant_name', $t->name);
        }
        $this->postJson('/api/auth/login', ['login' => 'NM-14', 'password' => 'wrong'])
            ->assertUnprocessable()->assertJsonValidationErrors('login');
    }

    public function test_same_admission_number_in_two_madrasas_asks_which_one(): void
    {
        $a = $this->madrasa('AAA111');
        $b = $this->madrasa('BBB222');
        $this->member($a, 'student', ['admission_no' => '101']);
        $second = $this->member($b, 'student', ['admission_no' => '101']);

        $this->postJson('/api/auth/login', ['login' => '101', 'password' => 'password'])
            ->assertStatus(409)->assertJsonPath('code', 'tenant_required')->assertJsonCount(2, 'tenants');
        $this->postJson('/api/auth/login', ['login' => '101', 'password' => 'password', 'tenant_code' => 'bbb222'])
            ->assertOk()->assertJsonPath('user.id', $second->id);
    }

    public function test_otp_login(): void
    {
        $u = $this->member($this->madrasa(), 'parent', ['phone' => '971501234567']);
        $this->postJson('/api/auth/otp/request', ['phone' => '+971 50 123 4567'])->assertOk();
        $code = $this->sms->sent['971501234567'];

        $this->postJson('/api/auth/otp/verify', ['phone' => '+971501234567', 'otp' => $code === '000000' ? '111111' : '000000'])
            ->assertUnprocessable()->assertJsonValidationErrors('otp');
        $this->postJson('/api/auth/otp/verify', ['phone' => '+971501234567', 'otp' => $code])
            ->assertOk()->assertJsonPath('user.id', $u->id);
        $this->assertNotNull($u->fresh()->phone_verified_at);
        // A code works once.
        $this->postJson('/api/auth/otp/verify', ['phone' => '+971501234567', 'otp' => $code])->assertUnprocessable();
    }

    public function test_otp_request_for_unknown_number_sends_nothing(): void
    {
        $this->postJson('/api/auth/otp/request', ['phone' => '+971500000000'])->assertOk();
        $this->assertSame([], $this->sms->sent);
    }

    public function test_new_guest_signs_up_without_code(): void
    {
        $this->postJson('/api/auth/guest', ['name' => 'Hamdan', 'age' => 8, 'parent_phone' => '+971 50 123 4567'])
            ->assertOk()->assertJsonPath('user.role', 'guest');
        $this->assertSame('971501234567', User::where('name', 'Hamdan')->value('phone'));
    }

    public function test_reusing_a_phone_needs_the_sms_code(): void
    {
        $owner = User::factory()->create(['role' => 'guest', 'name' => 'Hamdan', 'phone' => '971501234567']);

        // Before the fix, typing someone's phone number logged you into their account.
        $this->postJson('/api/auth/guest', ['name' => 'Intruder', 'parent_phone' => '+971501234567'])
            ->assertStatus(409)->assertJsonPath('code', 'otp_required');
        $this->assertSame('Hamdan', $owner->fresh()->name);

        $code = $this->sms->sent['971501234567'];
        $this->postJson('/api/auth/guest', ['name' => 'Hamdan', 'parent_phone' => '+971501234567', 'otp' => $code])
            ->assertOk()->assertJsonPath('user.id', $owner->id);
    }

    public function test_guest_joins_a_madrasa_with_its_code(): void
    {
        $t = $this->madrasa('NOON01');
        $guest = User::factory()->create(['role' => 'guest']);
        $this->as($guest);

        $this->postJson('/api/auth/join-tenant', ['code' => 'WRONG1'])->assertUnprocessable();
        $this->postJson('/api/auth/join-tenant', ['code' => 'noon01'])
            ->assertOk()->assertJsonPath('role', 'student')->assertJsonPath('tenant_id', $t->id);
    }

    public function test_guest_picks_an_institution_from_the_list_and_the_office_approves(): void
    {
        $t = $this->madrasa('NOON01');
        $guest = User::factory()->create(['role' => 'guest', 'name' => 'Hamdan']);
        // The list shows names, never codes.
        $list = $this->getJson('/api/institutions?q='.urlencode(substr($t->name, 0, 3)))->assertOk()->json();
        $this->assertSame($t->id, $list[0]['id']);
        $this->assertArrayNotHasKey('code', $list[0]);

        $this->as($guest);
        $this->postJson('/api/auth/join-tenant', ['tenant_id' => $t->id])->assertStatus(202)->assertJsonPath('requested', true);
        $this->postJson('/api/auth/join-tenant', ['tenant_id' => $t->id])->assertStatus(202); // asking twice: one request
        $this->assertSame('guest', $guest->fresh()->role);
        $this->assertNull($guest->fresh()->tenant_id);
        // Typing the full name also sends a request.
        $this->postJson('/api/auth/join-tenant', ['code' => strtolower($t->name)])->assertStatus(202);

        $admin = $this->member($t, 'admin', ['email' => 'a@noon.test']);
        $this->as($admin);
        $leads = $this->getJson('/api/admin/leads')->assertOk()->json();
        $req = collect($leads)->firstWhere('join_request', true);
        $this->assertNotNull($req);
        $this->assertCount(1, collect($leads)->where('source', 'app'));
        $this->postJson("/api/admin/leads/{$req['id']}/approve-join")->assertOk()->assertJsonPath('status', 'admitted')->assertJsonPath('join_request', false);
        $this->assertSame('student', $guest->fresh()->role);
        $this->assertSame($t->id, $guest->fresh()->tenant_id);
        $this->postJson("/api/admin/leads/{$req['id']}/approve-join")->assertUnprocessable();
    }

    public function test_a_student_changes_institution_with_the_new_code_or_a_request(): void
    {
        $a = $this->madrasa('AAAA11');
        $b = $this->madrasa('BBBB22');
        $c = $this->madrasa('CCCC33');
        $student = $this->member($a, 'student', ['email' => 's@noon.test']);
        $batch = Batch::create(['tenant_id' => $a->id, 'name' => 'A1', 'board' => 'AP', 'class_label' => '5', 'days' => [], 'start_time' => '5 PM', 'seats' => 10]);
        $batch->students()->attach($student->id);
        $this->as($student);

        $this->postJson('/api/auth/join-tenant', ['code' => 'aaaa11'])->assertUnprocessable(); // already there
        $this->postJson('/api/auth/join-tenant', ['code' => 'bbbb22'])->assertOk()->assertJsonPath('tenant_id', $b->id)->assertJsonPath('role', 'student');
        $this->assertCount(0, $student->fresh()->batches);

        // Picking from the list: the new office approves the move.
        $this->postJson('/api/auth/join-tenant', ['tenant_id' => $c->id])->assertStatus(202);
        $this->assertSame($b->id, $student->fresh()->tenant_id);
        $this->as($this->member($c, 'admin', ['email' => 'c@noon.test']));
        $req = collect($this->getJson('/api/admin/leads')->json())->firstWhere('join_request', true);
        $this->postJson("/api/admin/leads/{$req['id']}/approve-join")->assertOk();
        $this->assertSame($c->id, $student->fresh()->tenant_id);

        // Staff cannot use it.
        $this->as($this->member($a, 'teacher', ['email' => 't@noon.test']));
        $this->postJson('/api/auth/join-tenant', ['code' => 'bbbb22'])->assertUnprocessable();
    }

    public function test_blocked_user_and_inactive_madrasa_lose_access_at_once(): void
    {
        $t = $this->madrasa();
        $u = $this->member($t, 'teacher', ['email' => 't@noon.test']);
        $token = $u->createToken('app')->plainTextToken;
        $this->withToken($token)->getJson('/api/auth/me')->assertOk();

        $t->update(['active' => false]);
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/auth/me')->assertForbidden();
        $this->postJson('/api/auth/login', ['login' => 't@noon.test', 'password' => 'password'])->assertUnprocessable();

        $t->update(['active' => true]);
        $u->forceFill(['blocked' => true])->save();  // not mass-assignable on purpose
        $this->postJson('/api/auth/login', ['login' => 't@noon.test', 'password' => 'password'])->assertForbidden();
    }

    public function test_login_is_rate_limited(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/login', ['login' => 'x@y.test', 'password' => 'nope'])->assertUnprocessable();
        }
        $this->postJson('/api/auth/login', ['login' => 'x@y.test', 'password' => 'nope'])->assertStatus(429);
    }

    public function test_brothers_and_sisters_share_a_number_and_switch(): void
    {
        $this->postJson('/api/auth/guest', ['name' => 'Hamdan', 'age' => 9, 'parent_phone' => '+971501112233'])->assertOk();
        $first = User::where('phone', '971501112233')->first();
        // Same number again: SMS code, then "add as a new child".
        $this->postJson('/api/auth/guest', ['name' => 'Fathima', 'age' => 7, 'parent_phone' => '+971501112233'])->assertStatus(409);
        $code = $this->sms->sent['971501112233'];
        $r = $this->postJson('/api/auth/guest', ['name' => 'Fathima', 'age' => 7, 'parent_phone' => '+971501112233', 'otp' => $code, 'sibling' => true])
            ->assertOk()->assertJsonPath('user.name', 'Fathima')->json();
        $fathima = User::find($r['user']['id']);
        $this->assertNotSame($first->id, $fathima->id);
        $this->assertNull($fathima->phone);
        $this->assertSame($first->id, $fathima->family_id);

        // From inside the app: list, add a third child, switch.
        $this->withToken($r['token']);
        $this->getJson('/api/auth/family')->assertOk()->assertJsonCount(2)->assertJsonPath('1.current', true);
        $third = $this->postJson('/api/auth/family', ['name' => 'Ayaan', 'age' => 5])->assertOk()->json();
        $this->app['auth']->forgetGuards();
        $this->withToken($third['token'])->getJson('/api/auth/family')->assertJsonCount(3);
        $this->app['auth']->forgetGuards();
        $sw = $this->withToken($third['token'])->postJson("/api/auth/family/{$first->id}/switch")->assertOk()->assertJsonPath('user.name', 'Hamdan')->json();

        // Not someone else's child.
        $stranger = User::factory()->create(['role' => 'guest']);
        $this->app['auth']->forgetGuards();
        $this->withToken($sw['token'])->postJson("/api/auth/family/{$stranger->id}/switch")->assertNotFound();
        // Institution students with the same parent are siblings too.
        $t = $this->madrasa('FAM001');
        $p = $this->member($t, 'parent', ['email' => 'p@noon.test']);
        $a = $this->member($t, 'student', ['email' => 'a@noon.test']);
        $b = $this->member($t, 'student', ['email' => 'b@noon.test']);
        $a->forceFill(['parent_id' => $p->id])->save();
        $b->forceFill(['parent_id' => $p->id])->save();
        $this->app['auth']->forgetGuards();
        $this->as($a)->getJson('/api/auth/family')->assertJsonCount(2);
    }

    public function test_anyone_sets_their_own_profile_photo(): void
    {
        Storage::fake('public');
        $t = $this->madrasa('PHO001');
        $teacher = $this->member($t, 'teacher', ['email' => 'ph@noon.test']);
        $this->as($teacher)->post('/api/auth/photo', ['photo' => UploadedFile::fake()->image('me.jpg')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('id', $teacher->id);
        $this->assertNotNull($this->getJson('/api/auth/me')->json('photo_url'));
        $this->postJson('/api/auth/photo', ['remove' => true])->assertOk()->assertJsonPath('photo_url', null);
        $this->assertCount(0, Storage::disk('public')->allFiles());
    }
}
