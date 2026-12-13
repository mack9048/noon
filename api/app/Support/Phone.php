<?php

namespace App\Support;

class Phone
{
    /**
     * Digits with country code: "+971 50 123 4567" → "971501234567",
     * "98765 43210" → "919876543210" (default country code), "0091..." → "91...".
     */
    public static function normalize(?string $input, ?string $defaultCountryCode = null): ?string
    {
        if ($input === null) {
            return null;
        }
        $hasPlus = str_starts_with(ltrim($input), '+');
        $digits = preg_replace('/\D+/', '', $input);
        if ($digits === '') {
            return null;
        }
        if ($hasPlus) {
            return $digits;
        }
        if (str_starts_with($digits, '00')) {
            return substr($digits, 2);
        }
        $cc = $defaultCountryCode ?? (string) config('noon.default_country_code', '91');
        $local = ltrim($digits, '0');
        // A local number without its country code.
        if (strlen($local) <= 10 && ! str_starts_with($local, $cc)) {
            return $cc.$local;
        }

        return $local;
    }

    public static function looksLikePhone(string $input): bool
    {
        return ! str_contains($input, '@') && preg_match('/^\+?[\d\s\-()]{8,20}$/', $input) === 1;
    }

    /** Can this really be a phone number? 8-15 digits with country code; India: 10 digits starting 6-9. */
    public static function isValid(string $input): bool
    {
        $n = self::normalize($input);
        if ($n === null || ! preg_match('/^[1-9]\d{7,14}$/', $n)) {
            return false;
        }
        if (str_starts_with($n, '91')) {
            return preg_match('/^91[6-9]\d{9}$/', $n) === 1;
        }

        return true;
    }

    /** "919746487506" → "+91 97464 87506" (others: "+971 501234567"). */
    public static function display(?string $n): ?string
    {
        if (! $n) {
            return null;
        }
        if (preg_match('/^91(\d{5})(\d{5})$/', $n, $m)) {
            return "+91 {$m[1]} {$m[2]}";
        }

        return '+'.$n;
    }
}
