<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LessonResourcesTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_lesson_can_be_marked_as_subject_resources(): void
    {
        $boss = User::create(['name' => 'Boss', 'email' => 'boss@x.test', 'password' => 'secret123', 'role' => 'super']);
        $c = $this->as($boss)->postJson('/api/super/courses', ['title' => 'Class 5', 'category' => 'Fiqh', 'status' => 'published', 'audience' => 'all'])->json();
        $l = $this->as($boss)->postJson("/api/super/courses/{$c['id']}/lessons", ['title' => 'Fiqh games', 'resources' => true])->assertOk()->assertJsonPath('resources', true)->json();
        $this->as($boss)->putJson("/api/super/course-lessons/{$l['id']}", ['resources' => false])->assertOk()->assertJsonPath('resources', false);
        $this->as($boss)->putJson("/api/super/course-lessons/{$l['id']}", ['resources' => true])->assertOk();
        $this->as($boss)->getJson("/api/courses/{$c['id']}")->assertOk()->assertJsonPath('lessons.0.resources', true);
    }
}
