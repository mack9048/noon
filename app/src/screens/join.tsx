import { takeNextPath } from '@/lib/shop';
import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Header, Row, Screen, T } from '@/components/ui';
import { Field } from './auth';
import { PhoneInput } from '@/components/PhoneInput';
import { nameProblem, phoneProblem } from '@/lib/validate';
import { homeFor, useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { colors } from '@/theme/tokens';
import { say } from '@/lib/dialog';
import type { User } from '@/lib/types';
import { choiceReady, emptyChoice, InstitutionChoice, InstitutionPicker, joinInstitution } from '@/components/InstitutionPicker';

/**
 * Guest onboarding in one step: name / age / parent phone → straight to the guest dashboard.
 * Madrasa Support (board → class) and Noon Courses are both open from the dashboard,
 * so we no longer ask "choose one or both" or make the guest pick a board/class here.
 */

/** Home for the role, or the shop page a website visitor wanted before logging in. */
const afterLogin = (role: Parameters<typeof homeFor>[0]) => { const next = takeNextPath(); return next && role !== 'super' ? `${homeFor(role)}${next}` : homeFor(role); };
export function JoinScreen() {
  const { startGuest, refresh } = useAuth();
  // Optional: the institution's code (or pick it from the list). Leave empty to learn on your own.
  const [inst, setInst] = useState<InstitutionChoice>(emptyChoice);
  const [made, setMade] = useState<User | null>(null);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Shown when the parent phone already has an account: the SMS code proves it is theirs.
  const [needOtp, setNeedOtp] = useState(false);
  const [otp, setOtp] = useState('');

  const finish = async (sibling?: boolean) => {
    const bad = nameProblem(name, 'student name') || (!age.trim() || Number(age) < 3 || Number(age) > 99 ? 'Enter the age (3 to 99).' : null) || phoneProblem(phone, false);
    if (bad && !made) return setErr(bad);
    if (inst.text.trim() && !choiceReady(inst)) return setErr('Type the full institution code, or pick your institution from the list.');
    setBusy(true); setErr(null);
    try {
      // The account is made once; if the institution code was wrong, only that step is tried again.
      const u = made ?? await startGuest({
        name: name.trim(), age: Number(age), parent_phone: phone || undefined,
        otp: needOtp ? otp : undefined, sibling: needOtp ? sibling : undefined,
        board_id: null, class_id: null, course_ids: [],
      });
      setMade(u);
      if (u.role === 'guest' && choiceReady(inst)) {
        const r = await joinInstitution(inst);
        if (r.requested) {
          say(`Request sent to ${r.requested}. You can learn as a guest until the office approves it.`);
        } else {
          await refresh();
          return router.replace(afterLogin(r.user!.role) as any);
        }
      }
      // A verified number may belong to an institution account: open that app.
      router.replace(afterLogin(u.role) as any);
    } catch (e: any) {
      if (e instanceof ApiError && e.code === 'otp_required') {
        setNeedOtp(true);
        setErr(e.message);
      } else {
        setErr(e instanceof ApiError ? e.friendly : 'Something went wrong. Please try again.');
      }
    } finally { setBusy(false); }
  };

  return (
    <Screen bottomSpace={40}>
      <View style={{ maxWidth: 640, width: '100%', alignSelf: 'center', gap: 14 }}>
        <Header title="Hi! Let's start learning" subtitle="Tell us who is learning" />
        <Card style={{ gap: 12 }}>
          <Field label="Student name" value={name} onChangeText={setName} placeholder="eg. Hamdan" autoComplete="off" textContentType="none" />
          <Row gap={10}>
            <View style={{ width: 90 }}><Field label="Age" value={age} onChangeText={(v) => setAge(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="e.g. 10" /></View>
            <PhoneInput label="Parent's phone" value={phone} onChange={setPhone} />
          </Row>
          {needOtp ? (<>
            <Field label="SMS code" value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="6 digits" />
            <T v="small">This number already has a child on Noon Learn. Add {name.trim() || 'this child'} as a brother or sister — each child gets their own account, and you can switch between them in Settings.</T>
          </>) : null}
        </Card>
        <Card style={{ gap: 8 }}>
          <T style={{ fontWeight: '600' }}>Institution (optional)</T>
          <T v="small">Studying at a madrasa or institution? Type its code from the office, or find it by name. Leave empty to learn on your own — you can join later from Settings.</T>
          <InstitutionPicker value={inst} onChange={(c) => { setInst(c); setErr(null); }} />
        </Card>
        {err ? <T style={{ color: colors.red, textAlign: 'center' }}>{err}</T> : null}
        {needOtp && !made ? (<>
          <Button title={`Add ${name.trim() || 'child'} as a new child`} icon="person-add-outline" kind="yellow" loading={busy} disabled={otp.length !== 6} onPress={() => finish(true)} />
          <Button title="No, log in to the existing account" kind="ghost" disabled={busy || otp.length !== 6} onPress={() => finish(false)} />
        </>) : (
          <Button title={made ? 'Try again' : "Let's learn"} icon="arrow-forward" kind="yellow" loading={busy} disabled={needOtp && otp.length !== 6} onPress={() => finish()} />
        )}
      </View>
    </Screen>
  );
}
