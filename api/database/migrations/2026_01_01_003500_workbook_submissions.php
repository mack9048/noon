<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Interactive HTML workbooks handed in by students and marked by teachers.
 * Rows belong to the student + lesson workbook (workbook_key), not to the uploaded file, so deleting and
 * re-uploading a workbook never loses marks; titles are copied so history still reads well.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('workbook_submissions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->foreignId('course_id')->nullable()->constrained()->nullOnDelete();
            $t->foreignId('course_lesson_id')->nullable()->constrained('course_lessons')->nullOnDelete();
            $t->foreignId('course_item_id')->nullable()->constrained('course_items')->nullOnDelete();
            $t->string('workbook_key', 160);
            $t->string('title', 160);
            $t->string('course_title', 160)->nullable();
            $t->string('lesson_title', 160)->nullable();
            $t->string('file_path');
            $t->string('reviewed_path')->nullable();
            $t->unsignedInteger('answers_count')->default(0);
            $t->string('status', 12)->default('submitted'); // submitted | reviewed | redo
            $t->unsignedInteger('marks_obtained')->nullable();
            $t->unsignedInteger('marks_out_of')->nullable();
            $t->json('marks')->nullable();      // per answer: tick, star, excellent, super, welldone
            $t->unsignedInteger('ticks')->default(0);
            $t->unsignedInteger('stars')->default(0);
            $t->text('comment')->nullable();
            $t->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('reviewed_at')->nullable();
            $t->timestamps();
            $t->index(['user_id', 'workbook_key']);
            $t->index(['course_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('workbook_submissions');
    }
};
