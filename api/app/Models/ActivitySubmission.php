<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ActivitySubmission extends Model
{
    protected $fillable = ['activity_id', 'user_id', 'course_id', 'source', 'file_path', 'file_name', 'mime', 'status', 'marks_obtained', 'marks_out_of', 'comment', 'voice_path', 'reviewed_path', 'reviewed_by', 'reviewed_at'];

    protected function casts(): array
    {
        return ['reviewed_at' => 'datetime', 'marks_obtained' => 'float', 'marks_out_of' => 'float'];
    }

    public function activity(): BelongsTo
    {
        return $this->belongsTo(Activity::class)->withTrashed();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
