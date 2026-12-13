<?php

namespace App\Support;

class Passwords
{
    /** Random password without look-alike characters (0 O o 1 l I), always with letters and digits. */
    public static function generate(int $length = 8): string
    {
        $letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
        $digits = '23456789';
        $all = $letters.$digits;
        $out = $letters[random_int(0, strlen($letters) - 1)].$digits[random_int(0, strlen($digits) - 1)];
        for ($i = strlen($out); $i < $length; $i++) {
            $out .= $all[random_int(0, strlen($all) - 1)];
        }

        return 'Noon-'.str_shuffle($out);
    }
}
