<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Course folders live on the courses (courses.folder); this table only keeps a folder's picture.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('course_folders', function (Blueprint $t) {
            $t->id();
            $t->string('name', 60)->unique();
            $t->string('thumbnail_path')->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('course_folders');
    }
};
