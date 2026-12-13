// Delete my account: asks for the password, signs out, and the account can no longer be used.
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Header, Screen, T } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirmBox } from '@/lib/dialog';
import { colors, fonts } from '@/theme/tokens';

export function DeleteAccountScreen() {
  const { user, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const guest = user?.role === 'guest';
  const remove = async () => {
    setErr(null);
    if (!guest && !password) return setErr('Enter your password to confirm.');
    if (!(await confirmBox('Delete your account for good? You will be signed out and cannot sign in again.', { yes: 'Delete my account', danger: true }))) return;
    setBusy(true);
    try {
      await api.post('/me/delete', { password });
      await logout();
      router.replace('/login' as any);
    } catch (e) {
      const fields = e instanceof ApiError ? Object.values((e as any).errors ?? {}).flat() : [];
      setErr(String(fields[0] ?? (e instanceof ApiError ? e.message : 'Could not delete the account.')));
    } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Header title="Delete account" back backTo="/" />
      <View style={{ gap: 12, backgroundColor: '#FFF', borderRadius: 20, padding: 18, borderWidth: 1, borderColor: colors.line }}>
        <T style={{ fontFamily: fonts.semibold }}>This removes your Noon Learn account.</T>
        <T v="small">You will be signed out everywhere and cannot sign in again. Your child's school records (attendance, marks, fees) may be kept by the institution as the law requires. To delete a child's account, a parent can do it from the child's account or ask the institution.</T>
        {!guest ? (
          <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" placeholder="Your password" placeholderTextColor={colors.faint}
            accessibilityLabel="Your password" style={{ height: 48, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 14, fontSize: 15 }} />
        ) : null}
        {err ? <T style={{ color: colors.red }}>{err}</T> : null}
        <Button title={busy ? 'Deleting…' : 'Delete my account'} kind="danger" onPress={remove} disabled={busy} />
        <T v="small">Questions? See noonlearn.com/privacy#delete-account</T>
      </View>
    </Screen>
  );
}
