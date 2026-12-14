<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A subject's content is shown in sections (Textbook, Workbook, Audio book, Materials, Class test,
 * Activities, Recordings). Materials can also sit in folders the admin makes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('course_items', function (Blueprint $t) {
            $t->string('section', 12)->nullable()->after('kind');
            $t->string('folder', 80)->nullable()->after('section');
        });
    }

    public function down(): void
    {
        Schema::table('course_items', fn (Blueprint $t) => $t->dropColumn(['section', 'folder']));
    }
};
