<?php

namespace Tests\Feature;

use App\Models\User;
use Tests\TestCase;

class CleanupTestDataTest extends TestCase
{
    public function test_dry_run_changes_nothing_and_apply_soft_deletes_junk_only(): void
    {
        $t = $this->madrasa('NOON01');
        $good = $this->member($t, 'teacher', ['name' => 'Ustad Ali']);
        $junk = $this->member($t, 'teacher', ['name' => '1233']);
        $guest = User::factory()->create(['role' => 'guest']);

        $this->artisan('noon:cleanup-test-data', ['--tenant' => 'NONE99'])->assertSuccessful();
        $this->assertNotSoftDeleted('users', ['id' => $junk->id]);

        $this->artisan('noon:cleanup-test-data', ['--apply' => true, '--tenant' => 'NONE99'])->assertSuccessful();
        $this->assertSoftDeleted('users', ['id' => $junk->id]);
        $this->assertNotSoftDeleted('users', ['id' => $good->id]);
        $this->assertNotSoftDeleted('users', ['id' => $guest->id]);
    }
}
