<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A lesson marked "Subject resources" holds book-wide games, questions and exams instead of being a chapter. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('course_lessons', 'resources')) {
            Schema::table('course_lessons', fn (Blueprint $t) => $t->boolean('resources')->default(false));
        }
    }

    public function down(): void
    {
        Schema::table('course_lessons', fn (Blueprint $t) => $t->dropColumn('resources'));
    }
};
