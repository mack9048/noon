<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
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

    public function test_super_admin_sets_the_manual_order_of_courses(): void
    {
        $boss = User::create(['name' => 'Boss', 'email' => 'boss@x.test', 'password' => 'secret123', 'role' => 'super']);
        $a = $this->as($boss)->postJson('/api/super/courses', ['title' => 'A', 'category' => 'Arabic', 'status' => 'draft'])->json('id');
        $b = $this->as($boss)->postJson('/api/super/courses', ['title' => 'B', 'category' => 'Arabic', 'status' => 'draft'])->json('id');
        $this->postJson('/api/super/courses/reorder', ['ids' => [$b, $a]])->assertOk();
        $pos = collect($this->getJson('/api/super/courses')->json())->pluck('position', 'id');
        $this->assertSame([1, 2], [$pos[$b], $pos[$a]]);
        $t = User::create(['name' => 'T', 'email' => 't@x.test', 'password' => 'secret123', 'role' => 'teacher']);
        $this->as($t)->postJson('/api/super/courses/reorder', ['ids' => [$a, $b]])->assertForbidden();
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
        // A folder picture: set, follows a rename, removed.
        Storage::fake('public');
        $this->as($boss)->post('/api/super/course-folders/thumbnail', ['name' => 'Inkid courses', 'thumbnail' => UploadedFile::fake()->image('f.png')], ['Accept' => 'application/json'])->assertOk()->assertJsonStructure(['thumbnail_url']);
        $this->as($boss)->post('/api/super/course-folders/thumbnail', ['name' => 'Nope', 'thumbnail' => UploadedFile::fake()->image('f.png')], ['Accept' => 'application/json'])->assertNotFound();
        $this->as($boss)->putJson('/api/super/course-folders', ['from' => 'Inkid courses', 'to' => 'Inkid'])->assertOk();
        $this->as($boss)->getJson('/api/super/course-folders')->assertJsonCount(1)->assertJsonPath('0.name', 'Inkid');
        $this->as($boss)->postJson('/api/super/course-folders/thumbnail', ['name' => 'Inkid', 'remove' => true])->assertOk()->assertJsonPath('thumbnail_url', null);
        $this->as($boss)->getJson('/api/super/course-folders')->assertJsonCount(0);
        $this->assertCount(0, Storage::disk('public')->allFiles());
        $this->as($boss)->putJson('/api/super/course-folders', ['from' => 'Inkid', 'to' => 'Inkid courses'])->assertOk();

        // Deleting a folder sends it and its courses to the bin, still together; restore brings them back as they were.
        $status = collect($this->as($boss)->getJson('/api/super/courses')->json())->pluck('status')->sort()->values()->all();
        $this->as($boss)->deleteJson('/api/super/course-folders', ['name' => 'Inkid courses'])->assertOk()->assertJsonPath('courses', 2);
        $this->as($boss)->deleteJson('/api/super/course-folders', ['name' => 'Inkid courses'])->assertNotFound();
        $this->as($boss)->getJson('/api/super/courses')->assertJsonCount(0);
        $this->assertSame(['Inkid courses', 'Inkid courses'], collect($this->as($boss)->getJson('/api/super/courses?deleted=1')->json())->pluck('folder')->all());
        $this->as($boss)->postJson('/api/super/course-folders/restore', ['name' => 'Inkid courses'])->assertOk()->assertJsonPath('courses', 2);
        $this->assertSame($status, collect($this->as($boss)->getJson('/api/super/courses')->json())->pluck('status')->sort()->values()->all());
        // Deleting a folder for good: only from the bin, and only after typing DELETE.
        $this->as($boss)->deleteJson('/api/super/course-folders/forever', ['name' => 'Inkid courses', 'confirm' => 'DELETE'])->assertNotFound();
        $this->as($boss)->deleteJson('/api/super/course-folders', ['name' => 'Inkid courses'])->assertOk();
        $this->as($boss)->deleteJson('/api/super/course-folders/forever', ['name' => 'Inkid courses', 'confirm' => 'yes'])->assertUnprocessable();
        $this->as($boss)->getJson('/api/super/courses?deleted=1')->assertJsonCount(2);
        $this->as($boss)->deleteJson('/api/super/course-folders/forever', ['name' => 'Inkid courses', 'confirm' => 'DELETE'])->assertOk()->assertJsonPath('courses', 2);
        $this->as($boss)->getJson('/api/super/courses?deleted=1')->assertJsonCount(0);
        $t = User::create(['name' => 'T', 'email' => 't@x.test', 'password' => 'secret123', 'role' => 'teacher']);
        $this->as($t)->deleteJson('/api/super/course-folders', ['name' => 'X'])->assertForbidden();
    }
}
