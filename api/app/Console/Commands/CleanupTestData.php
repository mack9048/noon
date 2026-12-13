<?php

namespace App\Console\Commands;

use App\Models\Course;
use App\Models\Tenant;
use App\Models\User;
use App\Rules\PersonName;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

/**
 * Removes the test records found on 12 Dec 2026 (Day 1 bug report). Nothing is hard-deleted:
 * users and courses are soft-deleted, the test tenant is only switched off. Dry run by default.
 *
 *   php artisan noon:cleanup-test-data                 (list what would change)
 *   php artisan noon:cleanup-test-data --apply         (do it)
 *   php artisan noon:cleanup-test-data --apply --exclude=12,13 --guests
 */
class CleanupTestData extends Command
{
    protected $signature = 'noon:cleanup-test-data {--apply : Actually make the changes} {--exclude= : Comma-separated user ids to keep} {--guests : Also remove every guest account} {--tenant=8XNJQ6 : Code of the test tenant}';

    protected $description = 'Soft-delete the test users, test course and test tenant left by the Day 1 testing (dry run unless --apply)';

    public function handle(): int
    {
        $apply = (bool) $this->option('apply');
        $exclude = array_filter(array_map('intval', explode(',', (string) $this->option('exclude'))));
        $tenant = Tenant::where('code', strtoupper($this->option('tenant')))->first();

        $users = User::query()->whereNotIn('role', ['super'])->where('role', '!=', 'guest')->get()
            ->filter(fn (User $u) => ($tenant && $u->tenant_id === $tenant->id)
                || Validator::make(['n' => $u->name], ['n' => [new PersonName]])->fails())
            ->reject(fn (User $u) => in_array($u->id, $exclude, true));
        $guests = $this->option('guests') ? User::where('role', 'guest')->whereNotIn('id', $exclude)->get() : collect();
        $courses = Course::where('status', 'rejected')->where('title', 'Arabic for Beginners')->get();

        $this->info($apply ? 'APPLYING' : 'DRY RUN (nothing changes without --apply)');
        $this->line('Tenant to switch off: '.($tenant ? "{$tenant->name} ({$tenant->code})" : 'none found'));
        $this->table(['id', 'role', 'name', 'tenant'], $users->map(fn ($u) => [$u->id, $u->role, $u->name, $u->tenant_id])->all());
        $this->line('Guest accounts: '.($this->option('guests') ? $guests->count().' (will be removed)' : User::where('role', 'guest')->count().' (kept; add --guests to remove)'));
        $this->line('Courses: '.($courses->pluck('title')->join(', ') ?: 'none'));

        if (! $apply) {
            return self::SUCCESS;
        }
        $users->each->delete();
        $guests->each->delete();
        $courses->each->delete();
        $tenant?->update(['active' => false]);
        $this->info('Done. Users and courses are soft-deleted (recoverable); the tenant is switched off, not deleted.');

        return self::SUCCESS;
    }
}
