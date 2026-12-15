<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    public const ROLES = ['guest', 'student', 'parent', 'teacher', 'admin', 'super'];

    protected $fillable = [
        'tenant_id', 'name', 'role', 'email', 'phone', 'admission_no', 'age', 'joined_on', 'photo_path', 'board_id', 'class_id', 'syllabus', 'password',
    ];

    /** Mirror column defaults so a new model behaves like a loaded one. */
    protected $attributes = ['role' => 'student', 'blocked' => false];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'phone_verified_at' => 'datetime',
            'password' => 'hashed',
            'blocked' => 'boolean',
            'dashboard_board' => 'array',
        ];
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    public function board(): BelongsTo
    {
        return $this->belongsTo(Board::class);
    }

    public function schoolClass(): BelongsTo
    {
        return $this->belongsTo(SchoolClass::class, 'class_id');
    }

    /**
     * Brothers and sisters this account can switch to (itself included):
     * children added under the same phone / account (family_id), and students with the same parent account.
     */
    public function family()
    {
        $head = $this->family_id ?? $this->id;
        $learner = ['guest', 'student'];

        return User::query()->with('tenant')->whereIn('role', $learner)->where('blocked', false)
            ->where(function ($q) use ($head) {
                $q->where('id', $head)->orWhere('family_id', $head)->orWhere('id', $this->id);
                if ($this->parent_id) {
                    $q->orWhere('parent_id', $this->parent_id);
                }
            })
            ->orderBy('id')->get();
    }

    /** The profile picture, or null (the app then shows the first letter). */
    public function photoUrl(): ?string
    {
        return $this->photo_path ? Storage::disk('public')->url($this->photo_path) : null;
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(User::class, 'parent_id');
    }

    public function batches(): BelongsToMany
    {
        return $this->belongsToMany(Batch::class);
    }

    public function courses(): BelongsToMany
    {
        return $this->belongsToMany(Course::class)->withPivot(['progress', 'trial_ends_at', 'paid_at', 'enrolled_by'])->withTimestamps();
    }

    public function conversations(): BelongsToMany
    {
        return $this->belongsToMany(Conversation::class)->withPivot('last_read_message_id');
    }

    public function hasRole(string ...$roles): bool
    {
        return in_array($this->role, $roles, true);
    }

    /** Shape returned to the app (matches app/src/lib/types.ts → User). */
    public function toApp(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'role' => $this->role,
            'tenant_id' => $this->tenant_id,
            'tenant_name' => $this->tenant?->name,
            'tenant_code' => $this->tenant?->code,
            'tenant_phone' => $this->tenant?->phone,
            'tenant_address' => $this->tenant?->address,
            'tenant_logo_url' => $this->tenant?->logoUrl(),
            // Money and phone numbers follow the institution's country (default India).
            'currency' => $this->tenant?->currency ?? 'INR',
            'dial_code' => $this->tenant?->dial_code ?? '+91',
            'syllabus' => $this->syllabus,
            // For older app builds: ml = General, en = English Medium.
            'medium' => $this->syllabus ? ($this->syllabus === 'english' ? 'en' : 'ml') : null,
            'board_id' => $this->board_id,
            'class_id' => $this->class_id,
            'avatar_initial' => mb_substr($this->name, 0, 1),
            'photo_url' => $this->photoUrl(),
            // Profile details shown on the profile/bio pages
            'email' => $this->email,
            'phone' => $this->phone,
            'admission_no' => $this->admission_no,
            'board_name' => $this->board?->name,
            'class_label' => $this->schoolClass?->label,
            'parent' => $this->role === 'student' && $this->parent ? ['name' => $this->parent->name, 'phone' => $this->parent->phone] : null,
            'joined' => $this->created_at?->format('M Y'),
        ];
    }
}
