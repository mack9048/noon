<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Study tools: the super admin can invent new kinds, so the type is a short name, not a fixed list. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('study_tools', fn (Blueprint $t) => $t->string('type', 30)->change());
    }

    public function down(): void
    {
        Schema::table('study_tools', fn (Blueprint $t) => $t->string('type', 10)->change());
    }
};
