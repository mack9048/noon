<?php

namespace App\Rules;

use App\Support\Phone;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/** A phone number that can really exist: 8-15 digits with its country code; India = 10 digits starting 6-9. */
class PhoneNumber implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! Phone::isValid((string) $value)) {
            $fail('Please enter a valid phone number with its country code.');
        }
    }
}
