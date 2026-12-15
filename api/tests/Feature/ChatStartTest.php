<?php

namespace Tests\Feature;

use App\Models\Batch;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ChatStartTest extends TestCase
{
    use RefreshDatabase;

    public function test_student_and_teacher_start_a_chat_and_a_class_group(): void
    {
        $t = $this->madrasa('CHAT01');
        $other = $this->madrasa('CHAT02');
        $admin = $this->member($t, 'admin', ['name' => 'Office']);
        $teacher = $this->member($t, 'teacher', ['name' => 'Ustad']);
        $stranger = $this->member($t, 'teacher', ['name' => 'Not my teacher']);
        $outsider = $this->member($other, 'teacher');
        $s = $this->member($t, 'student', ['name' => 'Ayisha']);
        $s2 = $this->member($t, 'student', ['name' => 'Rayan']);
        $batch = Batch::create(['tenant_id' => $t->id, 'name' => 'Class 5', 'board' => 'AP', 'class_label' => '5', 'days' => ['Mo'], 'start_time' => '16:30', 'seats' => 10, 'class_teacher_id' => $teacher->id]);
        $batch->students()->attach([$s->id, $s2->id]);

        // Student sees their teacher and the office, not other teachers or other institutions.
        $c = $this->as($s)->getJson('/api/chat/contacts')->assertOk()->json();
        $ids = collect($c['people'])->pluck('id')->all();
        $this->assertEqualsCanonicalizing([$admin->id, $teacher->id], $ids);
        $this->assertSame([$batch->id], collect($c['groups'])->pluck('batch_id')->all());
        $this->postJson('/api/conversations', ['user_id' => $stranger->id])->assertNotFound();
        $this->postJson('/api/conversations', ['user_id' => $outsider->id])->assertNotFound();

        // Direct chat: opening twice gives the same chat; the teacher sees the message.
        $id = $this->postJson('/api/conversations', ['user_id' => $teacher->id])->assertOk()->json('id');
        $this->assertSame($id, $this->postJson('/api/conversations', ['user_id' => $teacher->id])->json('id'));
        $this->postJson("/api/conversations/{$id}/messages", ['kind' => 'text', 'body' => 'Salam ustad'])->assertOk();
        $this->as($teacher)->getJson('/api/conversations')->assertOk()->assertJsonPath('0.last_message', 'Salam ustad')->assertJsonPath('0.unread', 1);
        $this->assertSame($id, $this->postJson('/api/conversations', ['user_id' => $s->id])->json('id'));

        // Class group: teacher opens it, every student of the batch is in it.
        $g = $this->postJson('/api/conversations', ['batch_id' => $batch->id])->assertOk()->json('id');
        $this->postJson("/api/conversations/{$g}/messages", ['kind' => 'text', 'body' => 'Class at 5'])->assertOk();
        $this->as($s2)->getJson("/api/conversations/{$g}/messages")->assertOk()->assertJsonPath('0.body', 'Class at 5');
        $this->as($stranger)->postJson('/api/conversations', ['batch_id' => $batch->id])->assertNotFound();
    }
}
