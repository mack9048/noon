// One set of form rules, the same as the server's (api/app/Rules): names, phone numbers and passwords.
const COMMON = ['12345678', '123456789', '1234567890', '11111111', '00000000', '87654321', '12341234', 'password', 'password1', 'passw0rd',
  'qwertyui', 'qwerty123', 'abcd1234', 'abc12345', 'iloveyou', 'admin123', 'welcome1', 'noon1234', 'noonlearn', 'letmein1'];

export function passwordProblem(p: string): string | null {
  if (p.length < 8) return 'The password must be at least 8 characters.';
  if (!/\p{L}/u.test(p) || !/\d/.test(p)) return 'The password must have both letters and numbers.';
  if (COMMON.includes(p.toLowerCase()) || /^(.)\1+$/.test(p)) return 'That password is too easy to guess. Please choose another.';
  return null;
}

export function nameProblem(n: string, what = 'name'): string | null {
  const v = n.trim();
  if (!v) return `Enter the ${what}.`;
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u.test(v) || (v.match(/\p{L}/gu)?.length ?? 0) < 2) return `Enter a real ${what} (letters only, at least 2).`;
  return null;
}

/** `full` is "+<country code><number>" (what PhoneInput gives). India: 10 digits starting 6-9. */
export function phoneProblem(full: string, required = true): string | null {
  const d = full.replace(/\D/g, '');
  if (!d) return required ? 'Enter the phone number.' : null;
  if (d.startsWith('91')) return /^91[6-9]\d{9}$/.test(d) ? null : 'Enter a valid 10-digit Indian mobile number.';
  return /^[1-9]\d{7,14}$/.test(d) ? null : 'Enter a valid phone number.';
}

/** "+919746487506" → "+91 97464 87506" for display. */
export function showPhone(n?: string | null): string {
  if (!n) return '—';
  const d = n.replace(/\D/g, '');
  const m = d.match(/^91(\d{5})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : `+${d}`;
}
