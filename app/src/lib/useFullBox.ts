// Full screen for a lesson box that works everywhere.
// Browsers with the Fullscreen API (Android, computers) get real full screen; iPhone Safari,
// which only allows it for videos, gets the box stretched over the whole page instead.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

export const FULL_STYLE = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, width: '100vw', height: '100dvh', maxHeight: 'none', minHeight: 0, aspectRatio: 'auto', borderRadius: 0, zIndex: 99999 } as const;

export function useFullBox(box: { current: any }, opts: { landscape?: boolean } = {}) {
  const [full, setFull] = useState(false);
  const real = useRef(false);
  const saved = useRef<[HTMLElement, string, string, string, string][]>([]);
  // Stretching over the page: lift every parent above the menu and drop anything that traps a fixed box.
  const lift = (n: HTMLElement | null) => {
    saved.current = [];
    for (let a = n?.parentElement; a && a !== document.body; a = a.parentElement) {
      saved.current.push([a, a.style.zIndex, a.style.transform, a.style.filter, a.style.contain]);
      a.style.zIndex = '2147483646'; a.style.transform = 'none'; a.style.filter = 'none'; a.style.contain = 'none';
    }
  };
  const drop = () => {
    for (const [a, z, t, f, c] of saved.current) { a.style.zIndex = z; a.style.transform = t; a.style.filter = f; a.style.contain = c; }
    saved.current = [];
  };
  const doc: any = typeof document !== 'undefined' ? document : null;

  const exit = useCallback(() => {
    setFull(false);
    drop();
    if (real.current && doc) { real.current = false; (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc)?.catch?.(() => {}); }
    try { (screen as any).orientation?.unlock?.(); } catch { /* not supported */ }
  }, [doc]);

  const enter = useCallback(() => {
    if (Platform.OS !== 'web') return;
    setFull(true);
    const n = box.current;
    const f = n?.requestFullscreen ?? n?.webkitRequestFullscreen;
    if (f) {
      try {
        const p = f.call(n);
        real.current = true;
        p?.then?.(() => { if (opts.landscape) (screen as any).orientation?.lock?.('landscape')?.catch?.(() => {}); }).catch?.(() => { real.current = false; lift(n); });
      } catch { real.current = false; lift(n); }
    } else lift(n);
  }, [box, opts.landscape]);

  useEffect(() => {
    if (!doc) return;
    // Leaving real full screen (Back button, Esc, swipe) also leaves our mode.
    const onChange = () => { if (real.current && !(doc.fullscreenElement ?? doc.webkitFullscreenElement)) { real.current = false; setFull(false); drop(); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') exit(); };
    doc.addEventListener('fullscreenchange', onChange); doc.addEventListener('webkitfullscreenchange', onChange); doc.addEventListener('keydown', onKey);
    return () => { doc.removeEventListener('fullscreenchange', onChange); doc.removeEventListener('webkitfullscreenchange', onChange); doc.removeEventListener('keydown', onKey); };
  }, [doc, exit]);

  return { full, enter, exit, toggle: () => (full ? exit() : enter()) };
}
