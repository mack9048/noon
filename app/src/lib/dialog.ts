// Messages and confirmations shown inside the app (never the browser's alert / confirm boxes).
// <DialogHost /> is mounted once in the root layout; these functions talk to it.
type Toast = { id: number; text: string; tone: 'info' | 'error' };
type Ask = { id: number; text: string; yes: string; danger: boolean; done: (ok: boolean) => void };
type State = { toasts: Toast[]; ask: Ask | null };

let state: State = { toasts: [], ask: null };
const listeners = new Set<(s: State) => void>();
let seq = 1;
const set = (s: State) => { state = s; listeners.forEach((l) => l(s)); };

export const subscribeDialogs = (l: (s: State) => void) => { listeners.add(l); l(state); return () => { listeners.delete(l); }; };
export const dismissToast = (id: number) => set({ ...state, toasts: state.toasts.filter((t) => t.id !== id) });
export const answerAsk = (ok: boolean) => { const a = state.ask; set({ ...state, ask: null }); a?.done(ok); };

/** A short message that fades by itself (errors stay a little longer). */
export function say(msg: string, tone?: 'info' | 'error') {
  const t = tone ?? (/^(could not|can.?t|please|cannot|failed|error|you need|that|this .* (is|has)|enter |choose |give |add at least|the )/i.test(msg) ? 'error' : 'info');
  const id = seq++;
  set({ ...state, toasts: [...state.toasts.slice(-2), { id, text: msg, tone: t }] });
  setTimeout(() => dismissToast(id), t === 'error' ? 7000 : 4500);
}

/** Ask before doing something. Resolves true when the person agrees. */
export function confirmBox(msg: string, opts: { yes?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((done) => {
    state.ask?.done(false);
    set({ ...state, ask: { id: seq++, text: msg, yes: opts.yes ?? 'Yes', danger: opts.danger ?? /delete|remove|withdraw|cancel|block/i.test(msg), done } });
  });
}
