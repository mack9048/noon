// Shows the toasts and the confirmation box from lib/dialog. Mount once in the root layout.
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { T } from './ui';
import { answerAsk, dismissToast, subscribeDialogs } from '@/lib/dialog';
import { colors, fonts } from '@/theme/tokens';

export function DialogHost() {
  const [s, setS] = useState<Parameters<Parameters<typeof subscribeDialogs>[0]>[0]>({ toasts: [], ask: null });
  useEffect(() => subscribeDialogs(setS), []);
  useEffect(() => {
    if (Platform.OS !== 'web' || !s.ask) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') answerAsk(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [s.ask]);
  return (
    <>
      {s.toasts.length ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 14, left: 0, right: 0, alignItems: 'center', gap: 8, zIndex: 100000, paddingHorizontal: 14 } as any}>
          {s.toasts.map((t) => (
            <View key={t.id} accessibilityRole="alert" style={{ maxWidth: 560, width: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: t.tone === 'error' ? '#FDECEC' : '#0B3A47', borderRadius: 16, paddingVertical: 12, paddingLeft: 14, paddingRight: 6, borderWidth: t.tone === 'error' ? 1 : 0, borderColor: '#F3B8B8', shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 }}>
              <Ionicons name={t.tone === 'error' ? 'alert-circle' : 'checkmark-circle'} size={20} color={t.tone === 'error' ? colors.red : '#7EE0B5'} style={{ marginTop: 1 }} />
              <T style={{ flex: 1, color: t.tone === 'error' ? '#8A1F1F' : '#FFF', fontSize: 14, lineHeight: 20 }}>{t.text}</T>
              <Pressable accessibilityRole="button" accessibilityLabel="Close message" onPress={() => dismissToast(t.id)} style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={18} color={t.tone === 'error' ? '#8A1F1F' : '#FFF'} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <Modal visible={!!s.ask} transparent animationType="fade" onRequestClose={() => answerAsk(false)}>
        <Pressable accessibilityLabel="Close" onPress={() => answerAsk(false)} style={{ flex: 1, backgroundColor: 'rgba(11,42,53,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} style={{ width: '100%', maxWidth: 420, backgroundColor: '#FFF', borderRadius: 24, padding: 22, gap: 18 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => answerAsk(false)} style={{ position: 'absolute', top: 8, right: 8, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
            <T style={{ fontSize: 16, lineHeight: 24, paddingRight: 34 }}>{s.ask?.text}</T>
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <Pressable accessibilityRole="button" onPress={() => answerAsk(false)} style={{ height: 46, paddingHorizontal: 20, borderRadius: 23, borderWidth: 1.5, borderColor: colors.line, justifyContent: 'center' }}>
                <T style={{ fontFamily: fonts.semibold }}>Cancel</T>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => answerAsk(true)} style={{ height: 46, paddingHorizontal: 22, borderRadius: 23, backgroundColor: s.ask?.danger ? colors.red : colors.ink, justifyContent: 'center' }}>
                <T style={{ color: '#FFF', fontFamily: fonts.semibold }}>{s.ask?.yes}</T>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
