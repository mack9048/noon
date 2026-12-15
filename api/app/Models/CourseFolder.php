<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

/** A course folder's picture. The folder itself is the `folder` name on its courses. */
class CourseFolder extends Model
{
    protected $fillable = ['name', 'thumbnail_path'];

    public function thumbnailUrl(): ?string
    {
        return $this->thumbnail_path ? Storage::disk('public')->url($this->thumbnail_path) : null;
    }
}
