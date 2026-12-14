<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Super admin can sort courses into folders (e.g. "Madrasa courses", "Inkid"). Only for the Content list. */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('courses', 'folder')) {
            Schema::table('courses', fn (Blueprint $t) => $t->string('folder', 60)->nullable()->index());
        }
    }

    public function down(): void
    {
        Schema::table('courses', fn (Blueprint $t) => $t->dropColumn('folder'));
    }
};
