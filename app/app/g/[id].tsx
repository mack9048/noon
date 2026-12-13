// Shared game link (noonlearn.com/g/12): signed-in people go to the game; everyone else plays as a guest.
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { T } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';

export default function SharedGame() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading, startGuest } = useAuth() as any;
  useEffect(() => {
    if (loading || !/^\d+$/.test(String(id))) return;
    (async () => {
      try {
        if (user) return router.replace(`${homeFor(user.role)}/games/play/${id}` as any);
        await startGuest({ name: 'Guest' });
        router.replace(`/guest/games/play/${id}` as any);
      } catch { router.replace('/welcome' as any); }
    })();
  }, [id, user, loading]); // eslint-disable-line react-hooks/exhaustive-deps
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T>Opening the game…</T></View>;
}
