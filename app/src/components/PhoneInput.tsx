// Phone number with a country-code picker. Value in/out is "+<code><digits>" (or '' when empty).
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Input, Select } from './kit2';
import { T } from './ui';
import { COUNTRIES } from '@/lib/money';
import { useAuth } from '@/lib/auth';

const DIALS = COUNTRIES.map((c) => c.dial_code);

/** Split "+919746487506" → ["+91", "9746487506"]. */
export function splitPhone(v: string, fallback: string): [string, string] {
  const d = v.replace(/\D/g, '');
  if (!d) return [fallback, ''];
  if (v.trim().startsWith('+')) {
    const hit = [...DIALS].sort((a, b) => b.length - a.length).find((x) => d.startsWith(x.slice(1)));
    if (hit) return [hit, d.slice(hit.length - 1)];
  }
  return [fallback, d];
}

export function PhoneInput({ label, value, onChange, required, error, defaultDial }: {
  label: string; value: string; onChange: (full: string) => void; required?: boolean; error?: string | null; defaultDial?: string;
}) {
  const { user } = useAuth();
  const fallback = defaultDial ?? user?.dial_code ?? '+91';
  const [dial, national] = useMemo(() => splitPhone(value, fallback), [value, fallback]);
  const emit = (d: string, n: string) => onChange(n ? `${d}${n}` : '');
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 220 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ width: 118 }}>
          <Select label={label + (required ? '' : ' (optional)')} compact value={dial} options={COUNTRIES.map((c) => ({ key: c.dial_code, label: `${c.code} ${c.dial_code}` }))} onChange={(d) => emit(d, national)} />
        </View>
        <Input value={national} onChangeText={(t) => emit(dial, t.replace(/\D/g, '').slice(0, 14))} keyboardType="phone-pad" autoComplete="tel-national"
          placeholder={dial === '+91' ? '98765 43210' : 'Phone number'} accessibilityLabel={label} />
      </View>
      {error ? <T v="small" style={{ color: '#C62828' }}>{error}</T> : null}
    </View>
  );
}
