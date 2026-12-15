<?php

namespace Tests\Feature;

use App\Models\Board;
use App\Models\Course;
use App\Models\SchoolClass;
use App\Models\User;
use App\Support\Passwords;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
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

    public function test_admin_can_remove_a_student_set_a_photo_and_manage_other_admins(): void
    {
        Storage::fake('public');
        $t = $this->madrasa('NOON01');
        $admin = $this->member($t, 'admin');
        $student = $this->member($t, 'student');
        $otherTenantStudent = $this->member($this->madrasa('OTHER1'), 'student');

        $this->as($admin)->post("/api/admin/users/{$student->id}/photo", ['photo' => UploadedFile::fake()->image('kid.jpg')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonStructure(['photo_url']);
        $this->as($admin)->deleteJson("/api/admin/students/{$otherTenantStudent->id}")->assertNotFound();
        $this->as($admin)->deleteJson("/api/admin/students/{$student->id}")->assertOk();
        $this->assertSoftDeleted('users', ['id' => $student->id]);

        $new = $this->as($admin)->postJson('/api/admin/admins', ['name' => 'Second Admin', 'email' => 'second@example.com', 'password' => 'Madrasa2026x'])->assertCreated()->json('id');
        $this->as($admin)->getJson('/api/admin/admins')->assertOk()->assertJsonCount(2);
        $this->as($admin)->deleteJson("/api/admin/admins/{$admin->id}")->assertUnprocessable();
        $this->as($admin)->deleteJson("/api/admin/admins/{$new}")->assertOk();
    }

    public function test_activity_html_is_stored_privately_and_served_in_a_sandbox(): void
    {
        Storage::fake('local');
        $super = User::factory()->create(['role' => 'super']);
        $guest = User::factory()->create(['role' => 'guest']);
        $file = UploadedFile::fake()->createWithContent('wheel.html', '<p>wheel</p>');

        $id = $this->as($super)->post('/api/super/study-tools', ['type' => 'activity', 'title' => 'Pick Wheel', 'status' => 'live', 'file' => $file], ['Accept' => 'application/json'])
            ->assertSuccessful()->json('id');
        $this->as($guest)->getJson('/api/study-tools?type=activity')->assertOk()->assertJsonCount(1);
        $url = $this->as($guest)->postJson("/api/study-tools/{$id}/open")->assertOk()->assertJsonPath('html', true)->json('file_url');
        $path = parse_url($url, PHP_URL_PATH).'?'.parse_url($url, PHP_URL_QUERY);
        $this->get($path)->assertOk()->assertSee('<p>wheel</p>', false)->assertHeader('Content-Security-Policy');
        $this->get(parse_url($url, PHP_URL_PATH))->assertForbidden();
    }

    public function test_students_only_see_courses_for_their_own_class(): void
    {
        $t = $this->madrasa('NOON01');
        $board = Board::create(['code' => 'AP', 'name' => 'SKSVB (AP)', 'full_name' => 'Samastha', 'position' => 1]);
        $c3 = SchoolClass::create(['board_id' => $board->id, 'syllabus' => 'general', 'label' => '3', 'position' => 3]);
        $c2 = SchoolClass::create(['board_id' => $board->id, 'syllabus' => 'general', 'label' => '2', 'position' => 2]);
        $mk = fn ($title, $class) => tap(Course::create(['title' => $title, 'category' => 'Madrasa Support', 'status' => 'published', 'visibility' => 'all',
            'board_id' => $board->id, 'syllabus' => 'general', 'class_id' => $class?->id]), fn ($c) => $c->tenants()->attach($t->id, ['enabled' => true]));
        $three = $mk('Class 3 Tajweed', $c3);
        $two = $mk('Class 2 Tajweed', $c2);

        $student = $this->member($t, 'student', ['board_id' => $board->id, 'class_id' => $c3->id, 'syllabus' => 'general']);
        $titles = $this->as($student)->getJson('/api/courses')->assertOk()->json('*.title');
        $this->assertContains('Class 3 Tajweed', $titles);
        $this->assertNotContains('Class 2 Tajweed', $titles);
        $this->as($student)->getJson("/api/courses/{$two->id}")->assertNotFound();
        $this->as($student)->getJson("/api/courses/{$three->id}")->assertOk();
        // Once the admin adds the course to the student, it always shows (Madrasa Support is retired).
        $two->students()->attach($student->id, ['paid_at' => now()]);
        $this->as($student)->getJson("/api/courses/{$two->id}")->assertOk();

        // Institution admin is unchanged: sees both.
        $admin = $this->member($t, 'admin');
        $this->assertCount(2, $this->as($admin)->getJson('/api/courses')->assertOk()->json());
    }

    public function test_a_person_can_delete_their_own_account(): void
    {
        $t = $this->madrasa('NOON01');
        $only = $this->member($t, 'admin');
        $student = $this->member($t, 'student');
        $this->as($student)->postJson('/api/me/delete', ['password' => 'wrong-one'])->assertUnprocessable();
        $this->as($only)->postJson('/api/me/delete', ['password' => 'password'])->assertUnprocessable(); // only admin
        $this->as($student)->postJson('/api/me/delete', ['password' => 'password'])->assertOk();
        $this->assertSoftDeleted('users', ['id' => $student->id]);
    }
}
