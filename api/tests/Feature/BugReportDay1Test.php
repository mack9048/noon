<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\User;
use App\Support\Passwords;
use Tests\TestCase;

class BugReportDay1Test extends TestCase
{
    public function test_generated_passwords_have_no_lookalike_characters_and_pass_the_policy(): void
    {
        for ($i = 0; $i < 50; $i++) {
            $p = Passwords::generate();
            $this->assertDoesNotMatchRegularExpression('/[0OolIl1]/', substr($p, 5));
            $this->assertMatchesRegularExpression('/[A-Za-z]/', $p);
            $this->assertMatchesRegularExpression('/\d/', $p);
        }
    }

    public function test_teacher_can_be_edited_blocked_and_removed(): void
    {
        $t = $this->madrasa('NOON01');
        $admin = $this->member($t, 'admin');
        $teacher = $this->member($t, 'teacher');

        $this->as($admin)->putJson("/api/admin/teachers/{$teacher->id}", ['blocked' => true])->assertOk();
        $this->assertTrue((bool) $teacher->fresh()->blocked);
        $this->as($admin)->deleteJson("/api/admin/teachers/{$teacher->id}")->assertSuccessful();
        $this->assertSoftDeleted('users', ['id' => $teacher->id]);
    }

    public function test_weak_password_and_junk_name_are_rejected(): void
    {
        $t = $this->madrasa('NOON01');
        $admin = $this->member($t, 'admin');
        $this->as($admin)->postJson('/api/admin/teachers', ['name' => '1233', 'email' => 'a@example.com', 'phone' => '+919746487506', 'password' => 'Madrasa2026x'])->assertUnprocessable();
        $this->as($admin)->postJson('/api/admin/teachers', ['name' => 'Ustad Ali', 'email' => 'b@example.com', 'phone' => '+919746487506', 'password' => '12345678'])->assertUnprocessable();
    }

    public function test_admin_can_delete_own_unpublished_course_but_not_a_published_one(): void
    {
        $t = $this->madrasa('NOON01');
        $admin = $this->member($t, 'admin');
        $pending = Course::create(['title' => 'Pending one', 'category' => 'Duas', 'tenant_id' => $t->id, 'status' => 'pending', 'visibility' => 'madrasa']);
        $live = Course::create(['title' => 'Live one', 'category' => 'Duas', 'tenant_id' => $t->id, 'status' => 'published', 'visibility' => 'madrasa']);

        $this->as($admin)->deleteJson("/api/admin/courses/{$pending->id}")->assertOk();
        $this->assertSoftDeleted('courses', ['id' => $pending->id]);
        $this->as($admin)->deleteJson("/api/admin/courses/{$live->id}")->assertUnprocessable();
    }

    public function test_super_admin_can_block_and_remove_a_user_and_guests_in_bulk(): void
    {
        $super = User::factory()->create(['role' => 'super']);
        $guest = User::factory()->create(['role' => 'guest']);
        $this->as($super)->putJson("/api/super/users/{$guest->id}/block", ['blocked' => true])->assertOk();
        $this->as($super)->deleteJson('/api/super/users/guests', ['ids' => [$guest->id]])->assertOk();
        $this->assertSoftDeleted('users', ['id' => $guest->id]);
    }
}
