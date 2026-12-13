<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Storage;

class StudyTool extends Model
{
    use SoftDeletes;

    protected $fillable = ['type', 'title', 'author', 'file_path', 'is_new', 'status', 'board_id', 'views'];

    protected $casts = ['is_new' => 'boolean'];

    protected $appends = ['file_url'];

    protected $hidden = ['file_path'];

    public function getFileUrlAttribute(): ?string
    {
        return $this->file_path && $this->type !== 'activity' ? Storage::disk('public')->url($this->file_path) : null;
    }
}
