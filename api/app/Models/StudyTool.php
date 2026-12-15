<?php

namespace App\Models;

use App\Models\Concerns\ForClasses;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Storage;

class StudyTool extends Model
{
    use ForClasses, SoftDeletes;

    protected $fillable = ['type', 'title', 'author', 'file_path', 'is_new', 'status', 'board_id', 'course_ids', 'views'];

    protected $casts = ['is_new' => 'boolean', 'course_ids' => 'array'];

    protected $appends = ['file_url'];

    protected $hidden = ['file_path'];

    public function getFileUrlAttribute(): ?string
    {
        return $this->file_path && ! $this->isHtml() ? Storage::disk('public')->url($this->file_path) : null;
    }

    /** HTML tools are kept private and open from a signed, sandboxed link. */
    public function isHtml(): bool
    {
        return (bool) $this->file_path && str_starts_with($this->file_path, 'study-html/');
    }
}
