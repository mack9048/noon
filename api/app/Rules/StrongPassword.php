<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/** One password policy for every role: 8+ characters, letters and digits, not a common password. */
class StrongPassword implements ValidationRule
{
    private const COMMON = [
        '12345678', '123456789', '1234567890', '11111111', '00000000', '87654321', '12341234', 'password', 'password1', 'passw0rd',
        'qwertyui', 'qwerty123', 'abcd1234', 'abc12345', 'iloveyou', 'admin123', 'welcome1', 'noon1234', 'noonlearn', 'letmein1',
    ];

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        $v = (string) $value;
        if (strlen($v) < 8) {
            $fail('The password must be at least 8 characters.');
        } elseif (! preg_match('/\p{L}/u', $v) || ! preg_match('/\d/', $v)) {
            $fail('The password must have both letters and numbers.');
        } elseif (in_array(strtolower($v), self::COMMON, true) || preg_match('/^(.)\1+$/', $v)) {
            $fail('That password is too easy to guess. Please choose another.');
        }
    }
}
