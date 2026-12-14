<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class WorkbookTest extends TestCase
{
    use RefreshDatabase;

    private function studentCopy(array $answers): string
    {
        $pack = json_encode(['stamp' => 1, 'answers' => $answers]);

        return '<!doctype html><html><title>WB</title><main><button id="export">Save a copy</button><p id="status"></p></main><script id="saved" type="application/json">'.$pack.'</script></html>';
    }

    /** A teacher review file as the school makes it: review bar + the clean student workbook inside. */
    private function reviewFile(): string
    {
        $clean = base64_encode($this->studentCopy([]));

        return '<!doctype html><html><div class="reviewbar"><input type=file id=loadFile><button id=returnFile>Save reviewed copy</button></div>'
            ."<script>const clean= new TextDecoder().decode(Uint8Array.from(atob('{$clean}'),c=>c.charCodeAt(0)));</script></html>";
    }

    public function test_workbook_is_sent_marked_and_kept_after_the_file_is_replaced(): void
    {
        Storage::fake('local');
        $boss = User::create(['name' => 'Boss', 'email' => 'boss@x.test', 'password' => 'secret123', 'role' => 'super']);
        $t = Tenant::create(['name' => 'Institution A', 'code' => 'AAA111']);
        $s = User::create(['name' => 'Aysha', 'email' => 's@x.test', 'password' => 'secret123', 'role' => 'student', 'tenant_id' => $t->id]);
        $teacher = User::create(['name' => 'Teacher', 'email' => 't@x.test', 'password' => 'secret123', 'role' => 'teacher', 'tenant_id' => $t->id]);
        $c = $this->as($boss)->postJson('/api/super/courses', ['title' => 'Arabic', 'category' => 'Arabic', 'status' => 'published', 'audience' => 'all'])->json();
        Course::whereKey($c['id'])->update(['teacher_id' => $teacher->id]);
        $l = $this->as($boss)->postJson("/api/super/courses/{$c['id']}/lessons", ['title' => 'Lesson 01', 'free_preview' => true])->json();
        $up = fn () => $this->as($boss)->post("/api/super/course-lessons/{$l['id']}/items", ['kind' => 'html', 'title' => 'Workbook 01', 'section' => 'workbook',
            'file' => UploadedFile::fake()->createWithContent('Review-01.html', $this->reviewFile())])->assertOk()->json();
        $item = $up();
        $this->as($s)->postJson("/api/courses/{$c['id']}/enroll")->assertOk();

        // Student opens the clean workbook (never the teacher's review file) with the Noon bridge.
        $r = $this->as($s)->getJson("/api/course-items/{$item['id']}/open")->assertOk()->assertJsonPath('workbook', 'student')->json();
        $this->get(parse_url($r['url'], PHP_URL_PATH).'?'.parse_url($r['url'], PHP_URL_QUERY))->assertOk()->assertSee('noon-bridge', false)->assertDontSee('returnFile', false);

        // Sending an empty copy is refused; a copy with answers goes to the teacher.
        $this->as($s)->post("/api/course-items/{$item['id']}/workbook", ['file' => UploadedFile::fake()->createWithContent('a.html', $this->studentCopy(['name' => 'Aysha']))])->assertUnprocessable();
        $copy = $this->studentCopy(['name' => 'Aysha', 'balloon0' => ['text' => 'الله', 'lang' => 'ml'], 'r0-0-0' => [[[1, 2], [3, 4]]]]);
        $sub = $this->as($s)->post("/api/course-items/{$item['id']}/workbook", ['file' => UploadedFile::fake()->createWithContent('a.html', $copy)])->assertOk()
            ->assertJsonPath('0.status', 'submitted')->assertJsonPath('0.answers', 2)->json('0');

        // Teacher: list, open the review screen, then mark with a reviewed copy, marks and a comment.
        $this->as($teacher)->getJson("/api/manage/courses/{$c['id']}/workbooks")->assertOk()->assertJsonPath('0.student', 'Aysha');
        $o = $this->as($teacher)->getJson("/api/manage/workbooks/{$sub['id']}/open")->assertOk()->json();
        $this->assertNotNull($o['review_url']);
        $reviewed = $this->studentCopy(['name' => 'Aysha', 'balloon0' => ['text' => 'الله', 'lang' => 'ml'], 'r0-0-0' => [[[1, 2]]], '_marks' => ['balloon0' => ['mark' => 3, 'sig' => 'x'], 'r0-0-0' => ['mark' => 1, 'sig' => 'y']]]);
        $this->as($teacher)->post("/api/manage/workbooks/{$sub['id']}/review", ['file' => UploadedFile::fake()->createWithContent('Reviewed.html', $reviewed), 'marks_obtained' => 9, 'marks_out_of' => 10, 'comment' => 'Well done'])
            ->assertOk()->assertJsonPath('status', 'reviewed')->assertJsonPath('percent', 90)->assertJsonPath('ticks', 1)->assertJsonPath('stars', 1);

        // Another school's teacher cannot touch it.
        $t2 = Tenant::create(['name' => 'Institution B', 'code' => 'BBB222']);
        $other = User::create(['name' => 'Other', 'email' => 'o@x.test', 'password' => 'secret123', 'role' => 'teacher', 'tenant_id' => $t2->id]);
        $this->as($other)->getJson("/api/manage/workbooks/{$sub['id']}/open")->assertNotFound();

        // The student sees the result in academic growth.
        $this->as($s)->getJson('/api/me/workbooks')->assertOk()->assertJsonPath('summary.average', 90)->assertJsonPath('summary.reviewed', 1)->assertJsonPath('items.0.comment', 'Well done');

        // The workbook is deleted and uploaded again: marks stay and the new file resumes from the child's reviewed copy.
        $this->as($boss)->deleteJson("/api/super/course-items/{$item['id']}")->assertSuccessful();
        $this->as($s)->getJson('/api/me/workbooks')->assertJsonPath('items.0.percent', 90);
        $item2 = $up();
        $this->as($s)->getJson("/api/course-items/{$item2['id']}/workbook")->assertOk()->assertJsonPath('0.status', 'reviewed');
        $r2 = $this->as($s)->getJson("/api/course-items/{$item2['id']}/open")->json('url');
        $this->get(parse_url($r2, PHP_URL_PATH).'?'.parse_url($r2, PHP_URL_QUERY))->assertSee('balloon0', false);

        // Teacher asks for a redo.
        $this->as($teacher)->post("/api/manage/workbooks/{$sub['id']}/review", ['redo' => true, 'comment' => 'Write again'])->assertOk()->assertJsonPath('status', 'redo');
    }
}
