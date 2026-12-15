// Share a game: the link opens straight into the game, as a guest if the person has no account.
import { Linking, Platform } from 'react-native';

export const gameLink = (id: number | string, key?: string | null) => `https://www.noonlearn.com/g/${id}${key ? `?s=${encodeURIComponent(key)}` : ''}`;

export async function shareGame(g: { id: number; title: string; share_key?: string }) {
  const url = gameLink(g.id, g.share_key);
  const text = `Play "${g.title}" on Noon Learn: ${url}`;
  const nav: any = Platform.OS === 'web' ? (globalThis as any).navigator : null;
  if (nav?.share) { try { await nav.share({ title: g.title, text: `Play "${g.title}" on Noon Learn`, url }); return; } catch (e: any) { if (e?.name === 'AbortError') return; } }
  Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
}
