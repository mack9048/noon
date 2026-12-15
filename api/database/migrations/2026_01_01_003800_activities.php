<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Activities: an HTML (do it in the app) and/or PDF (print it) task for chosen classes; students hand in their work and teachers check it.
// Games and study tools can now also be limited to chosen classes (course_ids, null = everyone).
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('activities', function (Blueprint $t) {
            $t->id();
            $t->string('title', 150);
            $t->string('subject', 80)->nullable();
            $t->text('description')->nullable();
            $t->string('html_path')->nullable();          // private, opened through a signed sandboxed link
            $t->string('pdf_path')->nullable();           // private, the printable copy
            $t->string('thumbnail_url')->nullable();
            $t->json('course_ids')->nullable();           // classes that get it (null = every class)
            $t->string('status', 10)->default('draft');   // live | draft
            $t->unsignedInteger('position')->default(0)->index();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->softDeletes();
        });
        Schema::create('activity_submissions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('activity_id')->constrained()->cascadeOnDelete();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('course_id')->nullable()->constrained()->nullOnDelete();
            $t->string('source', 10);                     // online | upload
            $t->string('file_path');
            $t->string('file_name', 160)->nullable();
            $t->string('mime', 100)->nullable();
            $t->string('status', 12)->default('submitted')->index(); // submitted | reviewed | redo
            $t->decimal('marks_obtained', 6, 2)->nullable();
            $t->decimal('marks_out_of', 6, 2)->nullable();
            $t->text('comment')->nullable();
            $t->string('voice_path')->nullable();
            $t->string('reviewed_path')->nullable();
            $t->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('reviewed_at')->nullable();
            $t->timestamps();
            $t->index(['activity_id', 'user_id']);
        });
        Schema::table('games', fn (Blueprint $t) => $t->json('course_ids')->nullable());
        Schema::table('study_tools', fn (Blueprint $t) => $t->json('course_ids')->nullable());
    }

    public function down(): void
    {
        Schema::table('study_tools', fn (Blueprint $t) => $t->dropColumn('course_ids'));
        Schema::table('games', fn (Blueprint $t) => $t->dropColumn('course_ids'));
        Schema::dropIfExists('activity_submissions');
        Schema::dropIfExists('activities');
    }
};
