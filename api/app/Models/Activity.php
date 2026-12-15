<?php

namespace App\Models;

use App\Models\Concerns\ForClasses;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Activity extends Model
{
    use ForClasses, SoftDeletes;

    protected $fillable = ['title', 'subject', 'description', 'html_path', 'pdf_path', 'thumbnail_url', 'course_ids', 'status', 'position', 'created_by'];

    protected function casts(): array
    {
        return ['course_ids' => 'array', 'position' => 'integer'];
    }

    public function toApp(bool $admin = false): array
    {
        return [
            'id' => $this->id, 'title' => $this->title, 'subject' => $this->subject, 'description' => $this->description,
            'thumbnail_url' => $this->thumbnail_url, 'has_html' => (bool) $this->html_path, 'has_pdf' => (bool) $this->pdf_path,
        ] + ($admin ? [
            'course_ids' => $this->course_ids ?? [], 'status' => $this->status, 'position' => $this->position,
            'updated' => $this->updated_at?->diffForHumans(),
        ] : []);
    }
}
