// Shared game link (noonlearn.com/g/12?s=…): opens the game in the Noon Learn web app.
// Students, guests and super admins go to their own game page; teachers, admins and parents play it right here;
// everyone else becomes a guest first (no sign-up needed).
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { T } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';
import { GamePlayScreen } from '@/screens/htmlGames';

const OWN_PAGE = ['student', 'guest', 'super'];

export default function SharedGame() {
  const { id, s } = useLocalSearchParams<{ id: string; s?: string }>();
  const { user, loading, startGuest } = useAuth();
  const [failed, setFailed] = useState(false);
  const ok = /^\d+$/.test(String(id));
  const q = s ? `?s=${encodeURIComponent(String(s))}` : '';
  useEffect(() => {
    if (loading || !ok) return;
    if (user && !OWN_PAGE.includes(user.role)) return; // plays below
    (async () => {
      try {
        if (user) return router.replace(`${homeFor(user.role)}/games/play/${id}${q}` as any);
        await startGuest({ name: 'Guest' });
        router.replace(`/guest/games/play/${id}${q}` as any);
      } catch { setFailed(true); }
    })();
  }, [id, user, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  if (user && !OWN_PAGE.includes(user.role) && ok) return <GamePlayScreen />;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#0E1B33' }}>
      <T style={{ color: '#FFF', textAlign: 'center' }}>{!ok ? 'This game link is not right.' : failed ? 'Could not open the game. Please check your internet and open the link again.' : 'Opening the game…'}</T>
      {failed || !ok ? <T style={{ color: '#9FD3FF', textDecorationLine: 'underline' }} onPress={() => router.replace('/login' as any)}>Go to Noon Learn</T> : null}
    </View>
  );
}
