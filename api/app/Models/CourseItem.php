<?php

namespace App\Models;

use App\Support\Review;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CourseItem extends Model
{
    /** Teachers' unapproved content is hidden from students (App\Support\Review). */
    protected static function booted(): void
    {
        static::addGlobalScope(new Review);
    }

    protected $fillable = ['course_id', 'course_lesson_id', 'kind', 'section', 'folder', 'title', 'meta', 'url', 'body', 'file_path', 'file_size', 'thumbnail_path', 'starts_at', 'position', 'review_state', 'replaces_id', 'submitted_by'];

    protected $hidden = ['file_path'];

    protected $casts = ['starts_at' => 'datetime'];

    public const KINDS = ['live', 'video', 'audio', 'pdf', 'test', 'html', 'note', 'image', 'link'];

    /** Where a subject's content is shown to students. */
    public const SECTIONS = ['textbook', 'workbook', 'audio', 'materials', 'test', 'activities', 'recordings'];

    /** Items made before sections existed are placed by their kind. */
    public static function defaultSection(string $kind): string
    {
        return match ($kind) {
            'video' => 'recordings', 'audio' => 'audio', 'test' => 'test', 'html' => 'activities', default => 'materials',
        };
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(CourseLesson::class, 'course_lesson_id');
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }
}
