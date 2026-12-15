<?php

namespace App\Models;

use App\Models\Concerns\ForClasses;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Game extends Model
{
    use ForClasses, SoftDeletes;

    public const MODES = ['solo', 'group'];

    public const AUDIENCES = ['all', 'students', 'guests'];

    protected $fillable = ['title', 'description', 'html_path', 'html_size', 'thumbnail_url', 'mode', 'audience', 'tenant_ids', 'course_ids', 'age_group', 'status', 'position', 'plays', 'created_by'];

    protected function casts(): array
    {
        return ['tenant_ids' => 'array', 'course_ids' => 'array', 'position' => 'integer', 'plays' => 'integer', 'html_size' => 'integer'];
    }

    /** Live games this person may play, in display order. */
    public function scopeVisibleTo(Builder $q, User $user): Builder
    {
        $q->where('status', 'live')->orderBy('position')->orderBy('id');
        if ($user->hasRole('super')) {
            return $q;
        }
        if (! $user->hasRole('admin', 'teacher')) {
            $q->forClassesOf($user); // limited to chosen classes
        }
        if (! $user->tenant_id) {
            return $q->whereIn('audience', ['all', 'guests']);
        }

        return $q->whereIn('audience', ['all', 'students'])
            ->where(fn ($w) => $w->whereNull('tenant_ids')->orWhereJsonContains('tenant_ids', $user->tenant_id));
    }

    /** Secret part of a share link: anyone holding the link may play this game (while it is live). */
    public function shareKey(): string
    {
        return substr(hash_hmac('sha256', 'game-share:'.$this->id, (string) config('app.key')), 0, 16);
    }

    public function isVisibleTo(User $user): bool
    {
        return static::query()->whereKey($this->id)->visibleTo($user)->exists();
    }

    public function toApp(bool $admin = false): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'description' => $this->description,
            'thumbnail_url' => $this->thumbnail_url,
            'mode' => $this->mode,
            'age_group' => $this->age_group,
            'plays' => $this->plays,
            'share_key' => $this->shareKey(),
        ] + ($admin ? [
            'audience' => $this->audience,
            'tenant_ids' => $this->tenant_ids ?? [],
            'course_ids' => $this->course_ids ?? [],
            'status' => $this->status,
            'position' => $this->position,
            'html_size' => $this->html_size,
            'updated' => $this->updated_at?->diffForHumans(),
        ] : []);
    }
}
