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
}
