import React from 'react';
import { Image, Pressable, Text, View, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Slot, router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, shadow } from '@/theme/tokens';
import { useLayout } from '@/lib/useLayout';
import { useAuth } from '@/lib/auth';
import { ImpersonationBar } from './ImpersonationBar';
import { Logo } from './Logo';
import { NooniButton } from './Nooni';

export interface NavItem {
  href: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** Text shown instead of the icon, e.g. '₹' (Ionicons has no rupee sign). */
  glyph?: string;
  /** Extra path prefixes that should highlight this item. */
  match?: string[];
  /** Phone only: open this as a pop-up over the screen instead of navigating (student "More"). */
  sheet?: (close: () => void) => React.ReactNode;
}

/**
 * Responsive app frame used by every role:
 *  phone   → floating bottom tab bar
 *  tablet  → left icon rail
 *  desktop → left sidebar with logo, labels and user card
 */
export function AppShell({ items }: { items: NavItem[] }) {
  const { device } = useLayout();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, logout } = useAuth();
  const [sheetFor, setSheetFor] = React.useState<string | null>(null);
  React.useEffect(() => setSheetFor(null), [path]);

  // Only the most specific matching item is highlighted (so "Courses" never lights up together with "More").
  // A "*" in a match stands for one path part (e.g. a course id): /student/courses/*/subject.
  const wild = (p: string) => new RegExp(`^${p.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]+')}(/|$)`);
  const score = (it: NavItem) => Math.max(-1, ...[it.href, ...(it.match ?? [])].map((p) => (p.includes('*') ? (wild(p).test(path) ? p.length + 100 : -1)
    : /^\/[a-z]+$/.test(p) ? (path === p ? p.length : -1) : path === p || path.startsWith(p + '/') ? p.length : -1)));
  const best = Math.max(...items.map(score));
  const isActive = (it: NavItem) => best >= 0 && score(it) === best;

  // Full-screen routes (chat thread on phones, live class everywhere) hide the navigation.
  const fullScreen = /\/live\/[^/]+$/.test(path) || (device === 'phone' && /\/chat\/[^/]+$/.test(path));
  if (fullScreen) return <View style={{ flex: 1 }}><ImpersonationBar /><View style={{ flex: 1 }}><Slot /></View></View>;

  if (device === 'phone') {
    // The pop-up's little arrow points at the tab that opened it.
    const tabW = (Math.min(width, 592) - 32 - 16) / items.length;
    const arrowLeft = 8 + tabW * Math.max(0, items.findIndex((it) => it.href === sheetFor)) + tabW / 2 - 9;
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <ImpersonationBar />
        <View style={{ flex: 1 }}><Slot /><ReloadButton top={insets.top + 6} /></View>
        {user && !sheetFor ? <NooniButton /> : null}
        {sheetFor ? (
          <>
            <Pressable accessibilityLabel="Close menu" onPress={() => setSheetFor(null)} style={styles.scrim} />
            <View accessibilityRole="menu" style={[styles.sheet, { bottom: Math.max(insets.bottom, 12) + 92 }]}>
              {items.find((it) => it.href === sheetFor)?.sheet?.(() => setSheetFor(null))}
              <View pointerEvents="none" style={[styles.arrow, { left: arrowLeft }]} />
            </View>
          </>
        ) : null}
        <View accessibilityRole="tablist" style={[styles.bottom, { bottom: Math.max(insets.bottom, 12) + 8 }]}>
          {items.map((it) => {
            const open = sheetFor === it.href;
            const on = open || (!sheetFor && isActive(it));
            const shown: NavItem = open ? { ...it, label: 'Close', icon: 'close', glyph: undefined } : it;
            return (
              <Pressable key={it.href} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={open ? `Close ${it.label}` : it.label}
                onPress={() => (it.sheet ? setSheetFor(open ? null : it.href) : router.navigate(it.href as any))}
                style={[styles.bottomItem, on && { backgroundColor: open ? colors.ink : colors.teal }]}>
                <NavIcon item={shown} size={21} color={on ? '#FFF' : colors.muted} />
                <Text numberOfLines={1} style={[styles.bottomLabel, { color: on ? '#FFF' : colors.muted }]}>{shown.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  const wide = device === 'desktop';
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <ImpersonationBar />
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={[styles.side, { width: wide ? 248 : 96, paddingTop: insets.top + 20 }]}>
        <View style={{ paddingHorizontal: wide ? 20 : 0, alignItems: 'center', justifyContent: wide ? 'space-between' : 'center', flexDirection: wide ? 'row' : 'column', gap: 12, marginBottom: 24 }}>
          <Logo compact={!wide} />
          <ReloadButton />
        </View>
        {items.map((it) => {
          const on = isActive(it);
          return (
            <Pressable key={it.href} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => router.navigate(it.href as any)}
              style={({ hovered }: any) => [styles.sideItem, wide ? styles.sideItemWide : styles.sideItemRail, on ? { backgroundColor: colors.teal } : hovered && { backgroundColor: colors.bg }]}>
              <NavIcon item={it} size={22} color={on ? '#FFF' : colors.muted} />
              <Text style={{ color: on ? '#FFF' : colors.ink, fontFamily: on ? fonts.semibold : fonts.medium, fontSize: wide ? 15 : 11 }}>{it.label}</Text>
            </Pressable>
          );
        })}
        <View style={{ flex: 1 }} />
        {wide && user ? (
          <View style={styles.userCard}>
            {user.photo_url ? <Image source={{ uri: user.photo_url }} style={[styles.avatar, { overflow: 'hidden' }]} /> : <View style={styles.avatar}><Text style={{ fontFamily: fonts.semibold, color: colors.pink[1] }}>{user.name[0]}</Text></View>}
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.semibold, color: colors.ink }} numberOfLines={1}>{user.name}</Text>
              <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.muted }}>{user.role}</Text>
            </View>
            <Pressable accessibilityLabel="Log out" onPress={() => logout().then(() => router.replace('/login' as any))}>
              <Ionicons name="log-out-outline" size={20} color={colors.muted} />
            </Pressable>
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1 }}><Slot />{user ? <NooniButton /> : null}</View>
    </View>
    </View>
  );
}

/** Reload the app (the installed app has no browser reload button). */
export const reloadApp = () => { if (typeof window !== 'undefined' && window.location) window.location.reload(); };

function ReloadButton({ top }: { top?: number }) {
  const path = usePathname();
  // Dashboards have their own reload button in their header.
  if (top !== undefined && /^\/(admin|super|teacher)\/?$/.test(path)) return null;
  const reload = () => {
    if (typeof window !== 'undefined' && window.location) window.location.reload();
    else router.replace(path as any);
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Reload" onPress={reload}
      style={({ pressed, hovered }: any) => ({ ...(top !== undefined ? { position: 'absolute', top, left: '58%', marginLeft: -17 } : {}), width: 34, height: 34, borderRadius: 17,
        backgroundColor: hovered || pressed ? '#FFF' : 'rgba(255,255,255,0.85)', borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', ...shadow.card })}>
      <Ionicons name="refresh" size={17} color={colors.teal} />
    </Pressable>
  );
}

function NavIcon({ item, size, color }: { item: NavItem; size: number; color: string }) {
  if (item.glyph) {
    return <Text style={{ fontFamily: fonts.medium, fontSize: size, lineHeight: size + 2, color }}>{item.glyph}</Text>;
  }
  return <Ionicons name={item.icon} size={size} color={color} />;
}

const styles = StyleSheet.create({
  bottom: {
    position: 'absolute', left: 16, right: 16, height: 72, borderRadius: 36, backgroundColor: '#FFF',
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 2, maxWidth: 560, alignSelf: 'center', ...shadow.lifted,
  },
  arrow: { position: 'absolute', bottom: -8, width: 18, height: 18, borderRadius: 3, backgroundColor: colors.bg, transform: [{ rotate: '45deg' }] },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(11,42,53,0.42)' },
  sheet: { position: 'absolute', left: 16, right: 16, maxWidth: 560, alignSelf: 'center', borderRadius: 32, backgroundColor: colors.bg, padding: 16, gap: 12, ...shadow.lifted },
  bottomItem: { flex: 1, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', gap: 2 },
  bottomLabel: { fontFamily: fonts.medium, fontSize: 11 },
  side: { backgroundColor: '#FFF', paddingBottom: 20, borderRightWidth: 1, borderRightColor: colors.line, gap: 4 },
  sideItem: { borderRadius: 18, alignItems: 'center' },
  sideItemWide: { flexDirection: 'row', gap: 12, height: 50, paddingHorizontal: 16, marginHorizontal: 12 },
  sideItemRail: { height: 64, justifyContent: 'center', gap: 4, marginHorizontal: 10 },
  userCard: { flexDirection: 'row', alignItems: 'center', gap: 10, margin: 12, padding: 12, borderRadius: 18, backgroundColor: colors.bg },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.pink[0], alignItems: 'center', justifyContent: 'center' },
});
