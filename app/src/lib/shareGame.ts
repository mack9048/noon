// Share a game: the link opens straight into the game, as a guest if the person has no account.
import { Linking, Platform } from 'react-native';

export const gameLink = (id: number | string) => `https://www.noonlearn.com/g/${id}`;

export async function shareGame(g: { id: number; title: string }) {
  const url = gameLink(g.id);
  const text = `Play "${g.title}" on Noon Learn: ${url}`;
  const nav: any = Platform.OS === 'web' ? (globalThis as any).navigator : null;
  if (nav?.share) { try { await nav.share({ title: g.title, text: `Play "${g.title}" on Noon Learn`, url }); return; } catch { /* cancelled: fall back to WhatsApp */ } }
  Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
}
