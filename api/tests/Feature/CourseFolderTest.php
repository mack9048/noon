<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CourseFolderTest extends TestCase
{
    use RefreshDatabase;

    public function test_super_admin_puts_courses_in_folders(): void
    {
        $boss = User::create(['name' => 'Boss', 'email' => 'boss@x.test', 'password' => 'secret123', 'role' => 'super']);
        $c = $this->as($boss)->postJson('/api/super/courses', ['title' => 'Class 1', 'category' => 'Arabic', 'status' => 'draft'])->json();
        $this->as($boss)->putJson("/api/super/courses/{$c['id']}/folder", ['folder' => '  Madrasa   courses '])->assertOk()->assertJsonPath('folder', 'Madrasa courses');
        $this->as($boss)->getJson('/api/super/courses')->assertJsonPath('0.folder', 'Madrasa courses');
        $this->as($boss)->putJson("/api/super/courses/{$c['id']}/folder", ['folder' => ''])->assertOk()->assertJsonPath('folder', null);
        $t = User::create(['name' => 'T', 'email' => 't@x.test', 'password' => 'secret123', 'role' => 'teacher']);
        $this->as($t)->putJson("/api/super/courses/{$c['id']}/folder", ['folder' => 'X'])->assertForbidden();
    }

    public function test_super_admin_creates_renames_and_deletes_folders(): void
    {
        $boss = User::create(['name' => 'Boss', 'email' => 'boss@x.test', 'password' => 'secret123', 'role' => 'super']);
        $a = $this->as($boss)->postJson('/api/super/courses', ['title' => 'A', 'category' => 'Arabic', 'status' => 'draft'])->json('id');
        $b = $this->as($boss)->postJson('/api/super/courses', ['title' => 'B', 'category' => 'Arabic', 'status' => 'draft'])->json('id');
        $this->as($boss)->postJson('/api/super/course-folders', ['name' => ' Inkid ', 'course_ids' => [$a, $b]])->assertOk()->assertJsonPath('courses', 2);
        $this->as($boss)->postJson('/api/super/course-folders', ['name' => 'X', 'course_ids' => []])->assertStatus(422);
        $this->as($boss)->putJson('/api/super/course-folders', ['from' => 'Inkid', 'to' => 'Inkid courses'])->assertOk()->assertJsonPath('courses', 2);
        $this->as($boss)->putJson('/api/super/course-folders', ['from' => 'Nope', 'to' => 'Y'])->assertNotFound();
        $this->assertSame(['Inkid courses', 'Inkid courses'], collect($this->as($boss)->getJson('/api/super/courses')->json())->pluck('folder')->all());
        $this->as($boss)->deleteJson('/api/super/course-folders', ['name' => 'Inkid courses'])->assertOk()->assertJsonPath('courses', 2);
        $this->assertSame(2, collect($this->as($boss)->getJson('/api/super/courses')->json())->whereNull('folder')->count());
        $t = User::create(['name' => 'T', 'email' => 't@x.test', 'password' => 'secret123', 'role' => 'teacher']);
        $this->as($t)->deleteJson('/api/super/course-folders', ['name' => 'X'])->assertForbidden();
    }
}
