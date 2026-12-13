<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->date('joined_on')->nullable()->after('age');
        });
        // Existing students joined the day their account was made.
        DB::table('users')->whereNull('joined_on')->update(['joined_on' => DB::raw('DATE(created_at)')]);
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn('joined_on'));
    }
};
