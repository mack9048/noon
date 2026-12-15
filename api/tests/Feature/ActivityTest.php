<?php

namespace Tests\Feature;

use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ActivityTest extends TestCase
{
    use RefreshDatabase;

    private function signedGet(string $url)
    {
        return $this->get(parse_url($url, PHP_URL_PATH).'?'.parse_url($url, PHP_URL_QUERY));
    }

    public function test_activity_is_done_in_the_app_handed_in_and_checked(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        $boss = User::create(['name' => 'Boss', 'email' => 'boss@x.test', 'password' => 'secret123', 'role' => 'super']);
        $t = Tenant::create(['name' => 'Institution A', 'code' => 'AAA111']);
        $teacher = User::create(['name' => 'Teacher', 'email' => 't@x.test', 'password' => 'secret123', 'role' => 'teacher', 'tenant_id' => $t->id]);
        $s = User::create(['name' => 'Aysha', 'email' => 's@x.test', 'password' => 'secret123', 'role' => 'student', 'tenant_id' => $t->id]);
        $s2 = User::create(['name' => 'Bilal', 'email' => 's2@x.test', 'password' => 'secret123', 'role' => 'student', 'tenant_id' => $t->id]);
        $c5 = $this->as($boss)->postJson('/api/super/courses', ['title' => 'Class 5', 'category' => 'Arabic', 'status' => 'published', 'audience' => 'all'])->json('id');
        $c6 = $this->as($boss)->postJson('/api/super/courses', ['title' => 'Class 6', 'category' => 'Arabic', 'status' => 'published', 'audience' => 'all'])->json('id');
        $this->as($s)->postJson("/api/courses/$c5/enroll")->assertOk();
        $this->as($s2)->postJson("/api/courses/$c6/enroll")->assertOk();

        // Needs a file; then an HTML activity for Class 5 only.
        $this->as($boss)->post('/api/super/activities', ['title' => 'Empty'])->assertStatus(422);
        $page = '<!doctype html><html><head><title>Colour</title></head><body><input id="a"><canvas id="c"></canvas><script>var x=1</script></body></html>';
        $a = $this->as($boss)->post('/api/super/activities', ['title' => 'Colour the mosque', 'subject' => 'Fiqh', 'status' => 'live', 'course_ids' => (string) $c5,
            'html' => UploadedFile::fake()->createWithContent('a.html', $page), 'pdf' => UploadedFile::fake()->create('a.pdf', 20, 'application/pdf')])
            ->assertCreated()->assertJsonPath('course_ids', [$c5])->json();

        // Only Class 5 sees it.
        $this->as($s)->getJson('/api/activities')->assertOk()->assertJsonCount(1)->assertJsonPath('0.mine', null);
        $this->as($s2)->getJson('/api/activities')->assertOk()->assertJsonCount(0);
        $this->as($s2)->getJson("/api/activities/{$a['id']}")->assertNotFound();

        // Opening it: the page carries the Noon kit, the PDF prints.
        $o = $this->as($s)->getJson("/api/activities/{$a['id']}")->assertOk()->assertJsonPath('can_submit', true)->json();
        $this->signedGet($o['html_url'])->assertOk()->assertSee('noon-kit', false)->assertSee('Colour', false)->assertHeader('Content-Security-Policy');
        $this->signedGet($o['pdf_url'])->assertOk();

        // Hand in the finished page, then a photo of the paper copy.
        $done = '<!DOCTYPE html><html><head><meta name="noon-snapshot" content="student"></head><body><input id="a" value="Masjid"></body></html>';
        $sub = $this->as($s)->postJson("/api/activities/{$a['id']}/submit", ['html' => $done])->assertCreated()->assertJsonPath('status', 'submitted')->json();
        $this->as($s)->post("/api/activities/{$a['id']}/submit", ['file' => UploadedFile::fake()->createWithContent('a.exe', 'MZ')])->assertStatus(422);
        $photo = $this->as($s)->post("/api/activities/{$a['id']}/submit", ['file' => UploadedFile::fake()->image('paper.jpg', 40, 40)])->assertCreated()->json();
        $this->as($teacher)->postJson("/api/activities/{$a['id']}/submit", ['html' => $done])->assertForbidden();

        // The teacher of the institution checks it: pen marks, marks, comment, voice note, redo.
        $this->as($teacher)->getJson('/api/activity-submissions')->assertOk()->assertJsonCount(2)->assertJsonPath('0.student', 'Aysha')->assertJsonPath('0.class', 'Class 5');
        $open = $this->as($teacher)->getJson("/api/activity-submissions/{$photo['id']}/open")->assertOk()->assertJsonPath('kind', 'image')->json();
        $this->signedGet($open['review_url'])->assertOk()->assertSee('data:image/jpeg;base64', false)->assertSee("MODE='review'", false);
        $open = $this->as($teacher)->getJson("/api/activity-submissions/{$sub['id']}/open")->assertOk()->assertJsonPath('kind', 'html')->json();
        $this->signedGet($open['review_url'])->assertOk()->assertSee('Masjid', false);
        $this->as($teacher)->post("/api/activity-submissions/{$sub['id']}/review", ['marks_obtained' => 12, 'marks_out_of' => 10])->assertStatus(422);
        $this->as($teacher)->post("/api/activity-submissions/{$sub['id']}/review", [
            'marks_obtained' => 7, 'marks_out_of' => 10, 'comment' => 'Colour the dome too', 'redo' => 1,
            'html' => $done.'<img class="noon-ink-img">', 'voice' => UploadedFile::fake()->createWithContent('voice.webm', 'webm-bytes'),
        ])->assertOk()->assertJsonPath('status', 'redo')->assertJsonPath('marks_obtained', 7);

        // Another institution's teacher cannot see or check it.
        $t2 = Tenant::create(['name' => 'Institution B', 'code' => 'BBB222']);
        $other = User::create(['name' => 'Other', 'email' => 'o@x.test', 'password' => 'secret123', 'role' => 'teacher', 'tenant_id' => $t2->id]);
        $this->as($other)->getJson('/api/activity-submissions?status=all')->assertOk()->assertJsonCount(0);
        $this->as($other)->getJson("/api/activity-submissions/{$sub['id']}/open")->assertNotFound();
        $this->as($s)->getJson('/api/activity-submissions')->assertForbidden();

        // The child sees the feedback: redo, marks, comment, voice note and the teacher's marked copy.
        $mine = $this->as($s)->getJson("/api/activities/{$a['id']}")->json('mine');
        $fb = collect($mine)->firstWhere('id', $sub['id']);
        $this->assertSame('redo', $fb['status']);
        $this->assertSame('Colour the dome too', $fb['comment']);
        $this->assertTrue($fb['has_review_copy']);
        $this->signedGet($fb['voice_url'])->assertOk();
        $this->signedGet($fb['view_url'])->assertOk()->assertSee('noon-ink-img', false);
        $this->as($s)->getJson('/api/activities')->assertJsonPath('0.mine.status', 'submitted'); // latest hand-in is the photo
    }

    public function test_games_and_study_tools_can_be_limited_to_classes(): void
    {
        Storage::fake('local');
        $boss = User::create(['name' => 'Boss', 'email' => 'boss@x.test', 'password' => 'secret123', 'role' => 'super']);
        $t = Tenant::create(['name' => 'Institution A', 'code' => 'AAA111']);
        $s = User::create(['name' => 'Aysha', 'email' => 's@x.test', 'password' => 'secret123', 'role' => 'student', 'tenant_id' => $t->id]);
        $c5 = $this->as($boss)->postJson('/api/super/courses', ['title' => 'Class 5', 'category' => 'Arabic', 'status' => 'published', 'audience' => 'all'])->json('id');
        $c6 = $this->as($boss)->postJson('/api/super/courses', ['title' => 'Class 6', 'category' => 'Arabic', 'status' => 'published', 'audience' => 'all'])->json('id');
        $this->as($s)->postJson("/api/courses/$c5/enroll")->assertOk();
        $html = fn () => UploadedFile::fake()->createWithContent('g.html', '<html><body>game</body></html>');
        $this->as($boss)->post('/api/super/games', ['title' => 'Everyone', 'status' => 'live', 'html' => $html()])->assertCreated();
        $this->as($boss)->post('/api/super/games', ['title' => 'Class 5 game', 'status' => 'live', 'course_ids' => "$c5", 'html' => $html()])->assertCreated()->assertJsonPath('course_ids', [$c5]);
        $this->as($boss)->post('/api/super/games', ['title' => 'Class 6 game', 'status' => 'live', 'course_ids' => "[$c6]", 'html' => $html()])->assertCreated();
        $this->assertEqualsCanonicalizing(['Everyone', 'Class 5 game'], collect($this->as($s)->getJson('/api/games')->json())->pluck('title')->all());

        $this->as($boss)->postJson('/api/super/study-tools', ['type' => 'chart', 'title' => 'C6 chart', 'status' => 'live', 'course_ids' => [$c6]])->assertSuccessful();
        $this->as($boss)->postJson('/api/super/study-tools', ['type' => 'chart', 'title' => 'All chart', 'status' => 'live'])->assertSuccessful();
        $this->assertSame(['All chart'], collect($this->as($s)->getJson('/api/study-tools?type=chart')->json())->pluck('title')->all());
    }
}
