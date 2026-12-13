<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/** A person's name: letters (any language), spaces and . ' - only; at least 2 letters. */
class PersonName implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $v = trim((string) $value);
        if (! preg_match("/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u", $v) || preg_match_all('/\p{L}/u', $v) < 2) {
            $fail('Please enter a real name (letters only, at least 2).');
        }
    }
}
