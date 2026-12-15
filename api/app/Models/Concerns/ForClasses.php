<?php

namespace App\Models\Concerns;

use App\Models\Course;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/** Content shown only to chosen classes (course_ids; null = every class). Staff and the super admin see everything. */
trait ForClasses
{
    public function scopeForClassesOf(Builder $q, ?User $user): Builder
    {
        if ($user && $user->hasRole('super', 'admin', 'teacher')) {
            return $q;
        }
        $ids = $user ? $user->courses()->pluck('courses.id')->all() : [];

        return $q->where(function ($w) use ($ids) {
            $w->whereNull('course_ids');
            foreach ($ids as $id) {
                $w->orWhereJsonContains('course_ids', (int) $id);
            }
        });
    }

    /** Read course_ids from a JSON body or a multipart form ("1,4", "[1,4]" or "" for everyone). */
    public static function courseIdsFrom(Request $request): ?array
    {
        $raw = $request->input('course_ids');
        if (is_string($raw)) {
            $raw = trim($raw);
            $raw = str_starts_with($raw, '[') ? (json_decode($raw, true) ?: []) : array_filter(explode(',', $raw));
        }
        $ids = array_values(array_unique(array_filter(array_map('intval', (array) ($raw ?? [])))));

        return $ids ? Course::withTrashed()->whereIn('id', $ids)->pluck('id')->map(fn ($i) => (int) $i)->values()->all() ?: null : null;
    }
}
