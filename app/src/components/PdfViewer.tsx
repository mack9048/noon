// Inline PDF viewer for the web (PDF.js, self-hosted in /pdfjs): page navigation, zoom, full screen, download.
// Browsers show a blank frame when a PDF is embedded in an iframe, so the pages are drawn on canvases instead.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE, TOKEN_KEY } from '@/lib/api';
import { storage } from '@/lib/storage';

const el = React.createElement;
let loader: Promise<any> | null = null;
// The same PDF.js build as /pdfjs, from cdnjs first (the copy in /pdfjs does not reach the live site), then our own copy.
const SOURCES = ['https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174', '/pdfjs'];
function loadFrom(base: string): Promise<any> {
  const w = window as any;
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${base}/pdf.min.js`;
    s.onload = () => { if (!w.pdfjsLib) { reject(new Error('pdf.js')); return; } w.pdfjsLib.GlobalWorkerOptions.workerSrc = `${base}/pdf.worker.min.js`; resolve(w.pdfjsLib); };
    s.onerror = () => { s.remove(); reject(new Error('pdf.js')); };
    document.head.appendChild(s);
  });
}
function loadPdfJs(): Promise<any> {
  const w = window as any;
  if (w.pdfjsLib) return Promise.resolve(w.pdfjsLib);
  if (!loader) {
    loader = SOURCES.reduce<Promise<any>>((p, base) => p.catch(() => loadFrom(base)), Promise.reject(new Error('start')))
      .catch(() => { loader = null; throw new Error('Could not load the PDF viewer. Check the internet connection and try again.'); });
  }
  return loader;
}

type Props = { itemId: number; url: string; title: string; download?: boolean };

export function PdfViewer({ itemId, url, title, download = true }: Props) {
  const box = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const [doc, setDoc] = useState<any>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [full, setFull] = useState(false);
  const [width, setWidth] = useState(600);
  const [height, setHeight] = useState(800);

  // Fetch the file (through the API for uploaded PDFs, so the sign-in is sent) and open it.
  useEffect(() => {
    let dead = false;
    setBusy(true); setErr(null); setDoc(null); setPage(1);
    (async () => {
      try {
        const lib = await loadPdfJs();
        const token = await storage.get(TOKEN_KEY);
        let res = await fetch(`${API_BASE}/course-items/${itemId}/pdf`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!res.ok) res = await fetch(url); // a PDF that is only a link
        if (!res.ok) throw new Error(res.status === 403 ? 'This PDF opens after the free trial.' : 'Could not load this PDF.');
        const buf = new Uint8Array(await res.arrayBuffer());
        const d = await lib.getDocument({ data: buf.slice() }).promise;
        if (!dead) { setBytes(buf); setDoc(d); }
      } catch (e: any) { if (!dead) setErr(e?.message || 'Could not load this PDF.'); }
      finally { if (!dead) setBusy(false); }
    })();
    return () => { dead = true; };
  }, [itemId, url]);

  // Follow the size of the box (and full screen).
  useEffect(() => {
    const n = box.current; if (!n || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { setWidth(Math.max(240, (scroller.current?.clientWidth ?? n.clientWidth) - 24)); setHeight(Math.max(240, (scroller.current?.clientHeight ?? n.clientHeight) - 24)); });
    ro.observe(n); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  // Draw the current page.
  useEffect(() => {
    if (!doc || !canvas.current) return;
    let task: any; let dead = false;
    (async () => {
      const p = await doc.getPage(page);
      const base = p.getViewport({ scale: 1 });
      // zoom 100% = the whole page fits the box (width and height), so nothing is cut off at first
      const scale = Math.min(width / base.width, height / base.height) * zoom;
      const vp = p.getViewport({ scale });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const c = canvas.current!; const ctx = c.getContext('2d')!;
      c.width = Math.floor(vp.width * ratio); c.height = Math.floor(vp.height * ratio);
      c.style.width = `${Math.floor(vp.width)}px`; c.style.height = `${Math.floor(vp.height)}px`;
      task = p.render({ canvasContext: ctx, viewport: vp, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined });
      try { await task.promise; } catch { /* a newer render replaced this one */ }
      if (!dead) scroller.current?.scrollTo({ top: 0 });
    })();
    return () => { dead = true; try { task?.cancel(); } catch { /* ignore */ } };
  }, [doc, page, zoom, width, height]);

  const pages = doc?.numPages ?? 0;
  const go = useCallback((n: number) => setPage((p) => Math.min(Math.max(1, n), pages || 1)), [pages]);
  const fullscreen = () => {
    const n: any = box.current; if (!n) return;
    if (document.fullscreenElement) document.exitFullscreen?.(); else (n.requestFullscreen ?? n.webkitRequestFullscreen)?.call(n);
  };
  const save = () => {
    if (!bytes) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes as any], { type: 'application/pdf' }));
    a.download = `${title.replace(/[^\w\- ]+/g, '').trim() || 'workbook'}.pdf`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const btn = (label: string, text: string, onClick: () => void, disabled = false) =>
    el('button', { type: 'button', 'aria-label': label, title: label, onClick, disabled, style: { minWidth: 36, height: 36, padding: '0 10px', borderRadius: 18, border: 0, background: 'rgba(255,255,255,0.14)', color: '#FFF', fontSize: 14, fontWeight: 600, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1 } }, text);

  return el('div', { ref: box, style: { display: 'flex', flexDirection: 'column', width: '100%', height: '100%', background: '#1E2235' } },
    el('div', { style: { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', background: '#10162B', flexWrap: 'wrap', justifyContent: 'center' } },
      btn('Previous page', '‹', () => go(page - 1), page <= 1),
      el('span', { style: { color: '#FFF', fontSize: 13, minWidth: 64, textAlign: 'center' } }, pages ? `${page} / ${pages}` : '–'),
      btn('Next page', '›', () => go(page + 1), !pages || page >= pages),
      el('span', { style: { width: 8 } }),
      btn('Zoom out', '−', () => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2))), zoom <= 0.5),
      el('span', { style: { color: '#FFF', fontSize: 13, minWidth: 46, textAlign: 'center' } }, `${Math.round(zoom * 100)}%`),
      btn('Zoom in', '+', () => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2))), zoom >= 3),
      btn('Fit whole page', 'Fit', () => setZoom(1)),
      el('span', { style: { flex: 1 } }),
      btn(full ? 'Exit full screen' : 'Full screen', full ? 'Exit' : 'Full screen', fullscreen),
      download ? btn('Download', 'Download', save, !bytes) : null),
    el('div', { ref: scroller, style: { flex: 1, overflow: 'auto', display: 'flex', justifyContent: 'center', padding: 12 }, tabIndex: 0,
      onKeyDown: (e: any) => { if (e.key === 'ArrowRight' || e.key === 'PageDown') go(page + 1); if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(page - 1); } },
      err ? el('div', { style: { color: '#FFF', alignSelf: 'center', textAlign: 'center', padding: 20 } }, err)
        : busy ? el('div', { style: { color: '#FFF', alignSelf: 'center' } }, 'Loading…')
        : el('canvas', { ref: canvas, style: { background: '#FFF', boxShadow: '0 2px 12px rgba(0,0,0,0.4)', alignSelf: 'flex-start' } })));
}
