// Brothers and sisters on one phone / account: see them, switch with one tap, or add another child.
import React, { useState } from 'react';
import { Image, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, T } from './ui';
import { useApi } from '@/lib/useApi';
import { ApiError } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { say } from '@/lib/dialog';
import { nameProblem } from '@/lib/validate';
import { colors, fonts } from '@/theme/tokens';

type Member = { id: number; name: string; photo_url?: string | null; role: string; institution: string | null; current: boolean };
const TINTS = [colors.lav, colors.mint, colors.butter, colors.sky, colors.pink] as const;

export function FamilySwitcher() {
  const { switchFamily, addChild } = useAuth();
  const list = useApi<Member[]>('/auth/family');
  const [busy, setBusy] = useState<number | 'add' | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const members = list.data ?? [];

  const open = async (m: Member) => {
    if (m.current) return;
    setBusy(m.id);
    try { const u = await switchFamily(m.id); say(`Now learning as ${u.name}.`); router.replace(homeFor(u.role) as any); }
    catch (e) { say(e instanceof ApiError ? e.friendly : 'Could not switch. Please try again.'); }
    finally { setBusy(null); }
  };
  const add = async () => {
    const bad = nameProblem(name, 'child name') || (age && (Number(age) < 3 || Number(age) > 99) ? 'Enter the age (3 to 99).' : null);
    if (bad) return setErr(bad);
    setBusy('add'); setErr(null);
    try { const u = await addChild(name.trim(), age ? Number(age) : undefined); say(`${u.name} is added. Now learning as ${u.name}.`); router.replace(homeFor(u.role) as any); }
    catch (e) { setErr(e instanceof ApiError ? e.friendly : 'Could not add the child. Please try again.'); }
    finally { setBusy(null); }
  };

  return (
    <View style={{ gap: 10, paddingVertical: 10 }}>
      <T v="small">Brothers and sisters on this phone. Tap a name to switch.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {members.map((m, i) => {
          const tint = TINTS[i % TINTS.length];
          return (
            <Pressable key={m.id} accessibilityRole="button" accessibilityState={{ selected: m.current }} accessibilityLabel={m.current ? `${m.name}, current` : `Switch to ${m.name}`}
              onPress={() => open(m)} disabled={busy !== null}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingLeft: 8, paddingRight: 14, borderRadius: 24, borderWidth: 2, borderColor: m.current ? colors.violet : colors.line, backgroundColor: m.current ? '#F1EEFD' : '#FFF', opacity: busy === m.id ? 0.6 : 1 }}>
              {m.photo_url ? <Image source={{ uri: m.photo_url }} style={{ width: 34, height: 34, borderRadius: 17 }} /> : (
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center' }}>
                  <T style={{ fontFamily: fonts.semibold, color: tint[1] }}>{m.name.trim()[0]?.toUpperCase()}</T>
                </View>
              )}
              <View style={{ maxWidth: 150 }}>
                <T style={{ fontFamily: fonts.semibold }} numberOfLines={1}>{m.name}</T>
                <T v="small" numberOfLines={1}>{m.current ? 'You now' : m.institution ?? 'Learning free'}</T>
              </View>
              {m.current ? <Ionicons name="checkmark-circle" size={18} color={colors.violet} /> : null}
            </Pressable>
          );
        })}
        {!adding ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Add a child" onPress={() => setAdding(true)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 54, paddingHorizontal: 14, borderRadius: 24, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.violet }}>
            <Ionicons name="add" size={18} color={colors.violet} /><T style={{ fontFamily: fonts.semibold, color: colors.violet }}>Add a child</T>
          </Pressable>
        ) : null}
      </View>
      {adding ? (
        <View style={{ gap: 8, padding: 12, borderRadius: 18, backgroundColor: colors.bg }}>
          <T style={{ fontFamily: fonts.semibold }}>Add a brother or sister</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={name} onChangeText={(v) => { setName(v); setErr(null); }} placeholder="Child's name" placeholderTextColor={colors.muted} accessibilityLabel="Child's name"
              style={{ flex: 1, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, backgroundColor: '#FFF', paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, outlineStyle: 'none' } as any} />
            <TextInput value={age} onChangeText={(v) => setAge(v.replace(/\D/g, '').slice(0, 2))} placeholder="Age" keyboardType="number-pad" placeholderTextColor={colors.muted} accessibilityLabel="Age"
              style={{ width: 70, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, backgroundColor: '#FFF', paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 16, color: colors.ink, outlineStyle: 'none' } as any} />
          </View>
          {err ? <T style={{ color: colors.red }}>{err}</T> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Add and switch" icon="person-add-outline" style={{ flex: 1 }} loading={busy === 'add'} onPress={add} />
            <Button title="Cancel" kind="ghost" onPress={() => { setAdding(false); setErr(null); }} />
          </View>
          <T v="small">Each child gets their own classes, progress and games. Switch any time from here.</T>
        </View>
      ) : null}
    </View>
  );
}
