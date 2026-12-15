// Super admin "Content": Courses, Games and Resources (audio books and study tools) as grids,
// each filtered by status. Deleted items wait in a bin where they can be restored or deleted for good.
import React, { useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Input } from '@/components/kit2';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Empty, Grid, Loading, Row, Screen, T } from '@/components/ui';
import { Chips, demoNote, Tabs } from '@/components/kit';
import { api, ApiError } from '@/lib/api';
import { confirmBox, say } from '@/lib/dialog';
import { useApi } from '@/lib/useApi';
import { useLayout } from '@/lib/useLayout';
import { appendFile, pickImage } from '@/lib/pickImage';
import type { Course, StudyTool, ToolType } from '@/lib/types';
import type { HtmlGame } from '@/lib/games';
import { colors, fonts, scriptFont } from '@/theme/tokens';
import { ToolSheet, toolLabel, toolLabels } from './staff';
import { ActivityChecking, type Activity } from './activities';

type Tab = 'courses' | 'games' | 'activities' | 'resources';
type SuperCourse = Omit<Course, 'status'> & { status: string; institution?: string | null; deleted_at?: string | null; folder?: string | null; position?: number; created_at?: string | null };

/* Sorting the Content page, like a folder on a computer. Manual = the order set by dragging. */
type SortKey = 'manual' | 'az' | 'za' | 'new' | 'old';
const SORTS: { key: SortKey; label: string }[] = [{ key: 'manual', label: 'My order' }, { key: 'az', label: 'Name A–Z' }, { key: 'za', label: 'Name Z–A' }, { key: 'new', label: 'Newest' }, { key: 'old', label: 'Oldest' }];
const SORT_KEY = 'noon.contentSort';
const readSort = (): SortKey => { try { const v = globalThis.localStorage?.getItem(SORT_KEY); return (SORTS.find((x) => x.key === v)?.key) ?? 'manual'; } catch { return 'manual'; } };
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); // Class 2 before Class 10
const time = (c: SuperCourse) => (c.created_at ? Date.parse(c.created_at) : c.id);
function sortCourses(list: SuperCourse[], k: SortKey) {
  const out = [...list];
  if (k === 'az') return out.sort((a, b) => byName(a.title, b.title));
  if (k === 'za') return out.sort((a, b) => byName(b.title, a.title));
  if (k === 'new') return out.sort((a, b) => time(b) - time(a));
  if (k === 'old') return out.sort((a, b) => time(a) - time(b));
  // My order: placed courses first in their order, never-placed ones after them (newest first).
  return out.sort((a, b) => ((a.position || 1e9) - (b.position || 1e9)) || time(b) - time(a));
}
type Bin = { deleted_at?: string | null };
const GLYPH: Record<string, string> = { Arabic: 'ع', Quran: 'ق', Fiqh: 'ف', Seerah: 'س', Hifz: 'ح', Thajweed: 'ت', 'Duas & Adkar': 'د' };
const TOOL_ICON: Record<string, keyof typeof Ionicons.glyphMap> = { audio: 'headset', chart: 'bar-chart', adkar: 'moon', activity: 'game-controller' };
const TOOL_TINT: Record<string, readonly [string, string]> = { audio: colors.lav, chart: colors.butter, adkar: colors.mint, activity: colors.lav };
const err = (e: unknown) => demoNote(e instanceof ApiError ? e.message : 'Could not do that. Please try again.');
const ago = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '');

export function SuperContentScreen() {
  // The tab and filter live in the address, so Back from an edit page returns to the same list.
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab: Tab = params.tab === 'games' || params.tab === 'resources' || params.tab === 'activities' ? params.tab : 'courses';
  const setTab = (t: Tab) => router.setParams({ tab: t, status: undefined } as any);
  const [toolNew, setToolNew] = useState<ToolType | null>(null);
  const upload = () => (tab === 'courses' ? router.push('/super/courses/new' as any) : tab === 'games' ? router.push('/super/games/new' as any) : tab === 'activities' ? router.push('/super/activities/new' as any) : setToolNew('audio'));
  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <T v="h1">Content</T>
        <Button title={tab === 'courses' ? 'New course' : tab === 'games' ? 'Upload game' : tab === 'activities' ? 'Activity' : 'Add resource'} icon={tab === 'courses' || tab === 'activities' ? 'add' : 'cloud-upload-outline'} onPress={upload} style={{ height: 44 }} />
      </Row>
      <Tabs value={tab} onChange={setTab} options={[{ key: 'courses', label: 'Courses' }, { key: 'games', label: 'Games' }, { key: 'activities', label: 'Activities' }, { key: 'resources', label: 'Resources' }]} />
      {tab === 'courses' ? <CoursesGrid /> : tab === 'games' ? <GamesGrid /> : tab === 'activities' ? <ActivitiesGrid /> : <ResourcesGrid newType={toolNew} onNewDone={() => setToolNew(null)} />}
    </Screen>
  );
}

/** Restore / delete-for-good buttons on a card in the bin. Deleting for good needs DELETE typed in. */
function BinActions({ name, onRestore, onForever }: { name: string; onRestore: () => Promise<void>; onForever: (typed: string) => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const restore = async () => { setBusy(true); try { await onRestore(); } catch (e) { err(e); } finally { setBusy(false); } };
  return (
    <>
      <Row gap={6}>
        <Button title="Restore" icon="arrow-undo" loading={busy} style={{ height: 36, paddingHorizontal: 10, flex: 1 }} onPress={restore} />
        <Button title="Delete" kind="ghost" style={{ height: 36, paddingHorizontal: 10 }} onPress={() => setSure(true)} />
      </Row>
      <TypeToDelete open={sure} title={`Delete “${name}” for good?`} text="It is removed with its files and cannot be brought back." onClose={() => setSure(false)} onConfirm={onForever} />
    </>
  );
}

/** Deleting for good: the person must type DELETE before the red button works. */
export function TypeToDelete({ open, title, text, onClose, onConfirm }: { open: boolean; title: string; text: string; onClose: () => void; onConfirm: (typed: string) => Promise<void> }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) return null;
  const ok = typed.trim().toUpperCase() === 'DELETE';
  const close = () => { setTyped(''); onClose(); };
  const go = async () => { setBusy(true); try { await onConfirm(typed.trim()); close(); } catch (e) { err(e); } finally { setBusy(false); } };
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <Pressable accessibilityLabel="Close" onPress={close} style={{ flex: 1, backgroundColor: 'rgba(11,42,53,0.42)', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: '#FFF', borderRadius: 26, padding: 18, gap: 12, width: '100%', maxWidth: 440, alignSelf: 'center' }}>
          <Row gap={10}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#FDECEC', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="warning" size={20} color={colors.red} /></View>
            <T v="h3" style={{ flex: 1 }} numberOfLines={3}>{title}</T>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={20} color={colors.ink} /></Pressable>
          </Row>
          <T>{text}</T>
          <Input label="Type DELETE to confirm" value={typed} onChangeText={setTyped} placeholder="DELETE" autoCapitalize="characters" autoCorrect={false} />
          <Row gap={8}>
            <Button title="Delete for good" kind="danger" icon="trash" loading={busy} disabled={!ok} style={{ flex: 1 }} onPress={go} />
            <Button title="Keep" kind="ghost" onPress={close} />
          </Row>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/*
 * Moving a course onto a folder by dragging.
 *  - Computer: the browser's own drag and drop (mouse).
 *  - Phone / tablet: press and hold a course card, then slide it onto a folder and let go.
 * Drop places register here by key; a touch drag tells them when the finger is over them.
 */
const dropTargets = new Map<string, (id: number) => void>();
const TOUCH_OVER = 'noon-touch-over';
let lastDragEnd = 0;
/** True just after a drag ends, so letting go does not also open the course. */
const justDragged = () => Date.now() - lastDragEnd < 700;

function DragCard({ id, label, enabled, onStart, onEnd, children }: { id: number; label: string; enabled: boolean; onStart: (id: number) => void; onEnd: () => void; children: React.ReactNode }) {
  if (Platform.OS !== 'web' || !enabled) return <>{children}</>;
  const touchStart = (e: any) => {
    const t = e.touches?.[0];
    if (!t || e.touches.length > 1) return;
    const x0 = t.clientX, y0 = t.clientY;
    let ghost: HTMLDivElement | null = null;
    let over: string | null = null;
    const findTarget = (x: number, y: number) => {
      if (ghost) ghost.style.display = 'none';
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      if (ghost) ghost.style.display = 'flex';
      return el?.closest('[data-drop]')?.getAttribute('data-drop') ?? null;
    };
    const move = (ev: TouchEvent) => {
      const p = ev.touches[0];
      if (!ghost) { if (Math.abs(p.clientX - x0) > 10 || Math.abs(p.clientY - y0) > 10) cleanup(); return; } // a normal scroll
      ev.preventDefault();
      ghost.style.transform = `translate(${p.clientX - 70}px, ${p.clientY - 28}px)`;
      const k = findTarget(p.clientX, p.clientY);
      if (k !== over) { over = k; window.dispatchEvent(new CustomEvent(TOUCH_OVER, { detail: k })); }
    };
    const end = (ev: TouchEvent) => {
      if (ghost) {
        ev.preventDefault();
        const p = ev.changedTouches[0];
        const k = p ? findTarget(p.clientX, p.clientY) : null;
        lastDragEnd = Date.now();
        if (k) dropTargets.get(k)?.(id);
        else onEnd();
      }
      cleanup();
    };
    const timer = setTimeout(() => {
      ghost = document.createElement('div');
      ghost.textContent = `📁  ${label}`;
      Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', zIndex: '9999', display: 'flex', alignItems: 'center', maxWidth: '220px', padding: '10px 14px', borderRadius: '16px',
        background: '#5B43E0', color: '#FFF', font: '600 14px system-ui, sans-serif', boxShadow: '0 10px 30px rgba(0,0,0,.25)', pointerEvents: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        transform: `translate(${x0 - 70}px, ${y0 - 28}px)` });
      document.body.appendChild(ghost);
      (navigator as any).vibrate?.(25);
      onStart(id);
    }, 380);
    const cleanup = () => {
      clearTimeout(timer);
      ghost?.remove(); ghost = null;
      window.dispatchEvent(new CustomEvent(TOUCH_OVER, { detail: null }));
      document.removeEventListener('touchmove', move as any);
      document.removeEventListener('touchend', end as any);
      document.removeEventListener('touchcancel', cancel as any);
    };
    const cancel = () => { if (ghost) onEnd(); cleanup(); };
    document.addEventListener('touchmove', move as any, { passive: false });
    document.addEventListener('touchend', end as any, { passive: false });
    document.addEventListener('touchcancel', cancel as any);
  };
  return React.createElement('div', {
    draggable: true, title: 'Drag onto a folder to move it',
    onDragStart: (e: any) => { e.dataTransfer.setData('text/plain', `course:${id}`); e.dataTransfer.effectAllowed = 'move'; onStart(id); },
    onDragEnd: () => { lastDragEnd = Date.now(); onEnd(); },
    onTouchStart: touchStart,
    onContextMenu: (e: any) => e.preventDefault(),
    style: { cursor: 'grab', height: '100%', width: '100%', display: 'flex', flexDirection: 'column', WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' },
  }, children);
}

/** A place to drop a course (a folder, or “No folder”). */
function DropOn({ dropKey, onDrop, children, style }: { dropKey: string; onDrop: (id: number) => void; children: (over: boolean) => React.ReactNode; style?: any }) {
  const [over, setOver] = useState(false);
  const ref = React.useRef(onDrop);
  ref.current = onDrop;
  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    const fn = (id: number) => ref.current(id);
    dropTargets.set(dropKey, fn);
    const hover = (e: Event) => setOver((e as CustomEvent).detail === dropKey);
    window.addEventListener(TOUCH_OVER, hover);
    return () => { if (dropTargets.get(dropKey) === fn) dropTargets.delete(dropKey); window.removeEventListener(TOUCH_OVER, hover); };
  }, [dropKey]);
  if (Platform.OS !== 'web') return <>{children(false)}</>;
  return React.createElement('div', {
    'data-drop': dropKey,
    style: { height: '100%', width: '100%', display: 'flex', flexDirection: 'column', ...style },
    onDragOver: (e: any) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e: any) => { e.preventDefault(); setOver(false); const m = /^course:(\d+)$/.exec(e.dataTransfer.getData('text/plain') || ''); if (m) onDrop(Number(m[1])); },
  }, children(over));
}

function StatusPill({ text, tone }: { text: string; tone: 'green' | 'amber' | 'violet' | 'red' | 'grey' }) {
  const c = { green: colors.mint, amber: colors.butter, violet: colors.lav, red: ['#FBD9DC', colors.red] as const, grey: ['#E3ECEF', colors.muted] as const }[tone];
  return <View style={{ alignSelf: 'flex-start', backgroundColor: c[0], borderRadius: 12, paddingHorizontal: 10, height: 24, justifyContent: 'center' }}><T style={{ fontSize: 11, fontFamily: fonts.semibold, color: c[1] }}>{text}</T></View>;
}

/** A content card: coloured top with a glyph or picture, then title, details and status or bin actions. */
function ContentCard({ tint, glyph, image, icon, title, meta, status, onPress, bin }: {
  tint: readonly [string, string]; glyph?: string; image?: string | null; icon?: keyof typeof Ionicons.glyphMap; title: string; meta: string;
  status?: React.ReactNode; onPress?: () => void; bin?: React.ReactNode;
}) {
  const body = (
    <>
      <View style={{ height: 92, backgroundColor: tint[0], alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 16 }}>
        {image ? <Image source={{ uri: image }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} resizeMode="cover" accessibilityIgnoresInvertColors />
          : glyph ? <T style={{ fontFamily: fonts.arabic, fontSize: 40, color: tint[1] }}>{glyph}</T>
          : icon ? <Ionicons name={icon} size={36} color={tint[1]} /> : null}
        {status ? <View style={{ position: 'absolute', left: 10, top: 10 }}>{status}</View> : null}
      </View>
      <View style={{ padding: 12, gap: 4 }}>
        <T style={{ fontFamily: scriptFont(title), fontSize: 15, color: colors.ink }} numberOfLines={2}>{title}</T>
        <T v="small" numberOfLines={2}>{meta}</T>
        {bin ? <View style={{ marginTop: 6 }}>{bin}</View> : null}
      </View>
    </>
  );
  // Every tile fills its column, at least 200 high, so folders and courses line up.
  const card = { width: '100%' as const, flexGrow: 1, minHeight: 200, borderRadius: 22, backgroundColor: '#FFF', overflow: 'hidden' as const, borderWidth: 1, borderColor: colors.line };
  // Cards in the bin are not pressable themselves, so their Restore / Delete buttons work.
  if (!onPress) return <View style={card}>{body}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [card, { opacity: pressed ? 0.9 : 1 }]}>{body}</Pressable>;
}

const GRID = { phone: 2, tablet: 3, desktop: 4 } as const;

/* ---------- Courses ---------- */
type CourseFilter = 'published' | 'pending' | 'draft' | 'rejected' | 'deleted';
function CoursesGrid() {
  const live = useApi<SuperCourse[]>('/super/courses');
  const bin = useApi<SuperCourse[]>('/super/courses?deleted=1');
  const pics = useApi<{ name: string; thumbnail_url: string | null }[]>('/super/course-folders');
  const picOf = (name: string) => pics.data?.find((p) => p.name === name)?.thumbnail_url ?? null;
  const sp = useLocalSearchParams<{ status?: string; folder?: string }>();
  const f: CourseFilter = (['published', 'pending', 'draft', 'rejected', 'deleted'] as const).find((x) => x === sp.status) ?? 'published';
  const setF = (x: CourseFilter) => router.setParams({ status: x, folder: '' } as any);
  const all = live.data ?? [];
  const groups: Record<CourseFilter, SuperCourse[]> = {
    published: all.filter((c) => c.status === 'published'),
    pending: all.filter((c) => c.status === 'pending' || c.status === 'changes'),
    draft: all.filter((c) => c.status === 'draft'),
    rejected: all.filter((c) => c.status === 'rejected'),
    deleted: bin.data ?? [],
  };
  const folder = typeof sp.folder === 'string' && sp.folder ? sp.folder : null;
  const inStatus = groups[f];
  // Folders: the courses of the chosen status grouped by folder; open a folder to see its courses.
  const [sort, setSortState] = useState<SortKey>(readSort);
  const setSort = (k: SortKey) => { setSortState(k); try { globalThis.localStorage?.setItem(SORT_KEY, k); } catch { /* private mode */ } };
  const folders = [...new Set(inStatus.map((c) => c.folder).filter(Boolean) as string[])].sort((a, b) => (sort === 'za' ? byName(b, a) : byName(a, b)));
  const rows = sortCourses(folder ? inStatus.filter((c) => c.folder === folder) : inStatus.filter((c) => !c.folder), f === 'deleted' && sort === 'manual' ? 'new' : sort);
  const allFolders = [...new Set([...all, ...(bin.data ?? [])].map((c) => c.folder).filter(Boolean) as string[])].sort();
  const [moving, setMoving] = useState<SuperCourse | null>(null);
  const [editing, setEditing] = useState<FolderEdit | null>(null);
  const [forever, setForever] = useState<string | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const { device } = useLayout();
  const dragging = dragId != null ? all.find((c) => c.id === dragId) ?? null : null;
  const canDrag = Platform.OS === 'web' && f !== 'deleted';
  const touch = device === 'phone' || (Platform.OS === 'web' && typeof window !== 'undefined' && 'ontouchstart' in window && !window.matchMedia?.('(pointer: fine)').matches);
  const dropFolder = async (name: string) => {
    const n = all.filter((c) => c.folder === name).length;
    if (!(await confirmBox(`Move the folder “${name}” and its ${n} course${n === 1 ? '' : 's'} to the Recycle bin?\n\nStudents cannot open them while they are in the bin. You can restore the whole folder from the Recycle bin at any time.`, { yes: 'Move to Recycle bin', danger: true }))) return;
    try { await api.del(`/super/course-folders?name=${encodeURIComponent(name)}`); say(`“${name}” is in the Recycle bin. Restore it from there if this was a mistake.`); router.setParams({ folder: '' } as any); reload(); } catch (e) { err(e); }
  };
  const restoreFolder = async (name: string) => {
    try { const r = await api.post<{ courses: number }>('/super/course-folders/restore', { name }); say(`“${name}” is back with its ${r.courses} course${r.courses === 1 ? '' : 's'}.`); router.setParams({ folder: '', status: 'published' } as any); reload(); } catch (e) { err(e); }
  };
  // Drop a course on another course: it goes just before it, and the page switches to "My order".
  const placeBefore = async (id: number, beforeId: number) => {
    setDragId(null);
    if (id === beforeId || !rows.some((c) => c.id === id)) return;
    const ids = rows.map((c) => c.id).filter((x) => x !== id);
    ids.splice(ids.indexOf(beforeId), 0, id);
    const pos = new Map(ids.map((x, i) => [x, i + 1]));
    live.setData((live.data ?? []).map((c) => (pos.has(c.id) ? { ...c, position: pos.get(c.id) } : c)));
    if (sort !== 'manual') setSort('manual');
    try { await api.post('/super/courses/reorder', { ids }); } catch (e) { err(e); live.reload(); }
  };
  const moveTo = async (id: number, to: string | null) => {
    setDragId(null);
    const c = all.find((x) => x.id === id);
    if (!c || (c.folder ?? null) === to) return;
    try { await api.put(`/super/courses/${id}/folder`, { folder: to }); say(to ? `“${c.title}” moved to “${to}”.` : `“${c.title}” taken out of its folder.`); reload(); } catch (e) { err(e); }
  };
  const smallBtn = (label: string, icon: any, onPress: () => void, danger = false) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ height: 36, borderRadius: 18, paddingHorizontal: 12, backgroundColor: danger ? '#FDECEC' : '#F1EEFD', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ionicons name={icon} size={15} color={danger ? colors.red : colors.violet} /><T style={{ fontSize: 13, fontFamily: fonts.semibold, color: danger ? colors.red : colors.violet }}>{label}</T>
    </Pressable>
  );
  const reload = () => { live.reload(); bin.reload(); pics.reload(); };
  const setPicture = async (name: string, remove = false) => {
    try {
      const fd = new FormData();
      fd.append('name', name);
      if (remove) fd.append('remove', '1');
      else { const file = await pickImage(4); if (!file) return; appendFile(fd, 'thumbnail', file); }
      await api.post('/super/course-folders/thumbnail', fd);
      say(remove ? 'Picture removed.' : 'Folder picture saved.'); pics.reload();
    } catch (e) { e instanceof ApiError ? err(e) : say(e instanceof Error ? e.message : 'Could not upload the picture.'); }
  };
  const pill = (c: SuperCourse) => c.status === 'published' ? <StatusPill text="Published" tone="green" /> : c.status === 'pending' ? <StatusPill text="Waiting for approval" tone="violet" />
    : c.status === 'changes' ? <StatusPill text="Changes asked" tone="amber" /> : c.status === 'rejected' ? <StatusPill text="Rejected" tone="red" /> : <StatusPill text="Draft" tone="amber" />;
  return (
    <>
      <Chips value={f} onChange={setF} options={[
        { key: 'published', label: `Published · ${groups.published.length}` }, { key: 'pending', label: `Pending approval · ${groups.pending.length}` },
        { key: 'draft', label: `Drafts · ${groups.draft.length}` }, { key: 'rejected', label: `Rejected · ${groups.rejected.length}` }, { key: 'deleted', label: `Recycle bin · ${groups.deleted.length}` },
      ]} />
      <TypeToDelete open={!!forever} title={`Delete the folder “${forever}” for good?`} text={`All ${bin.data?.filter((c) => c.folder === forever).length ?? 0} courses in it are removed with their lessons and files, and cannot be brought back.`}
        onClose={() => setForever(null)} onConfirm={async (typed) => { await api.del(`/super/course-folders/forever?name=${encodeURIComponent(forever ?? '')}&confirm=${encodeURIComponent(typed)}`); say('Deleted for good.'); router.setParams({ folder: '' } as any); reload(); }} />
      {f === 'deleted' && !folder ? <T v="small" style={{ marginBottom: 8 }}>Deleted courses and folders wait here. Restore brings them back; Delete removes them for good (you must type DELETE).</T> : null}
      {canDrag && (touch || !dragging) ? <T v="small" style={{ marginBottom: 8 }}>{touch ? 'Tip: press and hold a course, then slide it onto a folder to move it.' : 'Tip: drag a course with the mouse and drop it on a folder to move it.'}</T> : null}
      {dragging ? (
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: 10, borderRadius: 18, backgroundColor: '#F1EEFD', borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.violet, marginBottom: 10 },
          touch ? ({ position: 'fixed', left: 12, right: 12, bottom: 96, zIndex: 60, marginBottom: 0, boxShadow: '0 10px 30px rgba(0,0,0,.18)' } as any) : null]}>
          <T v="small" style={{ fontFamily: fonts.semibold, color: colors.lav[1] }}>Drop “{dragging.title}” on:</T>
          {allFolders.filter((x) => x !== dragging.folder).map((x) => (
            <DropOn key={x} dropKey={`chip:${x}`} onDrop={(id) => moveTo(id, x)}>{(over) => (
              <View style={{ height: 36, borderRadius: 18, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: over ? colors.violet : '#FFF' }}>
                <Ionicons name="folder" size={15} color={over ? '#FFF' : colors.violet} /><T style={{ fontSize: 13, fontFamily: fonts.semibold, color: over ? '#FFF' : colors.lav[1] }}>{x}</T>
              </View>)}
            </DropOn>
          ))}
          {dragging.folder ? (
            <DropOn dropKey="chip:" onDrop={(id) => moveTo(id, null)}>{(over) => (
              <View style={{ height: 36, borderRadius: 18, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: over ? colors.ink : '#FFF' }}>
                <Ionicons name="exit-outline" size={15} color={over ? '#FFF' : colors.ink} /><T style={{ fontSize: 13, fontFamily: fonts.semibold, color: over ? '#FFF' : colors.ink }}>No folder</T>
              </View>)}
            </DropOn>
          ) : null}
        </View>
      ) : null}
      {f === 'pending' && rows.length ? <Button title="Open approvals" icon="checkmark-done" kind="ghost" style={{ alignSelf: 'flex-start', height: 40, marginBottom: 8 }} onPress={() => router.push('/super/approvals' as any)} /> : null}
      <FolderSheet course={moving} folders={allFolders} onClose={(changed) => { setMoving(null); if (changed) reload(); }} />
      <FolderEditor edit={editing} courses={all} folders={allFolders} onClose={(to) => { setEditing(null); if (to !== undefined) { reload(); if (to) router.setParams({ folder: to } as any); } }} />
      {!folder && f !== 'deleted' && (touch || !dragging) ? (
        <View style={{ flexDirection: 'row', marginBottom: 10 }}>{smallBtn('New folder', 'folder-open-outline', () => setEditing({ mode: 'new' }))}</View>
      ) : null}
      {rows.length + (folder ? 0 : folders.length) > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 10 }}>
          <Ionicons name="swap-vertical" size={16} color={colors.muted} /><T v="small">Sort:</T>
          {SORTS.filter((x) => f !== 'deleted' || x.key !== 'manual').map((x) => {
            const on = (f === 'deleted' && sort === 'manual' ? 'new' : sort) === x.key;
            return (
              <Pressable key={x.key} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Sort by ${x.label}`} onPress={() => setSort(x.key)}
                style={{ height: 32, borderRadius: 16, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: on ? colors.violet : '#FFF', borderWidth: 1, borderColor: on ? colors.violet : colors.line }}>
                <T style={{ fontSize: 12, fontFamily: fonts.semibold, color: on ? '#FFF' : colors.ink }}>{x.label}</T>
              </Pressable>
            );
          })}
          {canDrag && rows.length > 1 ? <T v="small" style={{ flexBasis: '100%' }}>{touch ? 'Press and hold a course, then slide it onto another course to put it there.' : 'Drag a course onto another course to put it there.'}</T> : null}
        </View>
      ) : null}
      {folder ? (
        <View style={{ gap: 8, marginBottom: 10 }}>
        <Row gap={10}>
          <Pressable accessibilityRole="button" accessibilityLabel="All courses" onPress={() => router.setParams({ folder: '' } as any)}
            style={{ height: 40, borderRadius: 20, paddingHorizontal: 14, backgroundColor: '#FFF', borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="arrow-back" size={16} color={colors.ink} /><T style={{ fontFamily: fonts.semibold }}>All courses</T>
          </Pressable>
          {picOf(folder) ? <Image source={{ uri: picOf(folder)! }} style={{ width: 32, height: 32, borderRadius: 8 }} /> : <Ionicons name="folder-open" size={20} color={colors.violet} />}<T v="h3" numberOfLines={1} style={{ flex: 1 }}>{folder}</T>
        </Row>
        {f === 'deleted' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {smallBtn('Restore folder', 'arrow-undo', () => restoreFolder(folder))}
            {smallBtn('Delete folder for good', 'trash-outline', () => setForever(folder), true)}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {smallBtn('Add courses', 'add-circle-outline', () => setEditing({ mode: 'add', name: folder }))}
            {smallBtn('Rename', 'create-outline', () => setEditing({ mode: 'rename', name: folder }))}
            {smallBtn(picOf(folder) ? 'Change picture' : 'Add picture', 'image-outline', () => setPicture(folder))}
            {picOf(folder) ? smallBtn('Remove picture', 'close-circle-outline', () => setPicture(folder, true)) : null}
            {smallBtn('Delete folder', 'trash-outline', () => dropFolder(folder), true)}
          </View>
        )}
        </View>
      ) : null}
      {(live.loading && !live.data) || (f === 'deleted' && bin.loading && !bin.data) ? <Loading /> : !rows.length && (folder || !folders.length) ? <Empty text={f === 'deleted' ? 'The bin is empty.' : 'No courses here.'} /> : (
        <Grid cols={GRID} gap={10}>
          {(folder ? [] : folders).map((name) => {
            const list = inStatus.filter((c) => c.folder === name);
            const pic = picOf(name);
            const tile = (over: boolean) => (
              <Pressable accessibilityRole="button" accessibilityLabel={`Folder ${name}, ${list.length} courses`} onPress={() => !justDragged() && router.setParams({ folder: name } as any)}
                style={({ pressed }) => ({ width: '100%', flexGrow: 1, borderRadius: 22, backgroundColor: over ? '#DCD3FF' : f === 'deleted' ? '#EEF1F3' : colors.lav[0], minHeight: 200, padding: pic ? 0 : 16, overflow: 'hidden', justifyContent: 'space-between', opacity: pressed ? 0.9 : 1, borderWidth: over ? 2.5 : 1, borderColor: over ? colors.violet : '#C9BEF5', borderStyle: over ? 'dashed' : 'solid' })}>
                {pic ? (
                  <View style={{ height: 104, backgroundColor: '#FFF' }}>
                    <Image source={{ uri: pic }} resizeMode="cover" style={{ width: '100%', height: '100%', opacity: over || f === 'deleted' ? 0.55 : 1 }} />
                    <View style={{ position: 'absolute', left: 8, top: 8, width: 30, height: 30, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={over ? 'folder-open' : 'folder'} size={18} color={colors.violet} /></View>
                  </View>
                ) : <Ionicons name={over ? 'folder-open' : 'folder'} size={44} color={f === 'deleted' ? colors.muted : colors.violet} />}
                <View style={{ gap: 2, padding: pic ? 12 : 0 }}>
                  <T style={{ fontFamily: scriptFont(name), fontSize: 16, color: colors.lav[1] }} numberOfLines={2}>{name}</T>
                  <T v="small">{over ? 'Drop here' : `${list.length} course${list.length === 1 ? '' : 's'}${f === 'deleted' ? ' · in bin' : ''}`}</T>
                </View>
              </Pressable>
            );
            return canDrag ? <DropOn key={`folder-${name}`} dropKey={`folder:${name}`} onDrop={(id) => moveTo(id, name)}>{tile}</DropOn> : <React.Fragment key={`folder-${name}`}>{tile(false)}</React.Fragment>;
          })}
          {rows.map((c) => (
            <DropOn key={c.id} dropKey={`course:${c.id}`} onDrop={(id) => placeBefore(id, c.id)}>{(overCard) => (
            <View style={{ flex: 1, borderRadius: 24, borderLeftWidth: overCard && dragId !== c.id ? 4 : 0, borderLeftColor: colors.violet, paddingLeft: overCard && dragId !== c.id ? 4 : 0 }}>
            <DragCard id={c.id} label={c.title} enabled={canDrag} onStart={setDragId} onEnd={() => setDragId(null)}>
            <ContentCard tint={[c.cover + '33', c.cover]} glyph={GLYPH[c.category] ?? c.title[0]} image={(c as any).thumbnail_url ?? c.logo_url} title={c.title}
              meta={[`${c.lessons_count} lesson${c.lessons_count === 1 ? '' : 's'}${(c as any).items_count != null && (c as any).items_count !== c.lessons_count ? ` · ${(c as any).items_count} item${(c as any).items_count === 1 ? '' : 's'}` : ''}`, (c as any).empty_lessons_count ? `${(c as any).empty_lessons_count} empty` : null, c.category, c.institution ? `by ${c.institution}` : null, f === 'deleted' && c.deleted_at ? `deleted ${ago(c.deleted_at)}` : null].filter(Boolean).join(' · ')}
              status={f === 'deleted' ? <StatusPill text="Deleted" tone="grey" /> : pill(c)}
              onPress={f === 'deleted' ? undefined : () => !justDragged() && router.push((f === 'pending' ? '/super/approvals' : `/super/courses/${c.id}`) as any)}
              bin={f === 'deleted' ? <BinActions name={c.title} onRestore={async () => { await api.post(`/super/courses/${c.id}/restore`); say(`“${c.title}” is back as a draft${c.folder ? ` in “${c.folder}”` : ''}. Publish it again when ready.`); reload(); }} onForever={async (typed) => { await api.del(`/super/courses/${c.id}/forever?confirm=${encodeURIComponent(typed)}`); reload(); }} />
                : <Pressable accessibilityRole="button" accessibilityLabel={`Move ${c.title} to a folder`} onPress={() => setMoving(c)}
                    style={{ alignSelf: 'flex-start', height: 32, borderRadius: 16, paddingHorizontal: 12, backgroundColor: '#F1EEFD', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="folder-outline" size={14} color={colors.violet} /><T style={{ fontSize: 12, fontFamily: fonts.semibold, color: colors.violet }}>{c.folder ? 'Move' : 'Add to folder'}</T>
                  </Pressable>} />
            </DragCard>
            </View>)}
            </DropOn>
          ))}
        </Grid>
      )}
    </>
  );
}

/** Put a course in a folder: pick one, make a new one, or take it out of its folder. */
function FolderSheet({ course, folders, onClose }: { course: SuperCourse | null; folders: string[]; onClose: (changed: boolean) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  if (!course) return null;
  const save = async (folder: string | null) => {
    setBusy(true);
    try { await api.put(`/super/courses/${course.id}/folder`, { folder }); setName(''); onClose(true); } catch (e) { err(e); } finally { setBusy(false); }
  };
  return (
    <Modal transparent animationType="fade" onRequestClose={() => onClose(false)}>
      <Pressable accessibilityLabel="Close" onPress={() => onClose(false)} style={{ flex: 1, backgroundColor: 'rgba(11,42,53,0.42)', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: '#FFF', borderRadius: 26, padding: 18, gap: 12, width: '100%', maxWidth: 440, alignSelf: 'center' }}>
          <Row><T v="h3" style={{ flex: 1 }} numberOfLines={2}>Folder for “{course.title}”</T>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => onClose(false)} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={20} color={colors.ink} /></Pressable>
          </Row>
          {folders.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {folders.map((x) => (
                <Pressable key={x} accessibilityRole="button" disabled={busy} onPress={() => save(x)}
                  style={{ height: 40, borderRadius: 20, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: x === course.folder ? colors.violet : colors.lav[0] }}>
                  <Ionicons name="folder" size={15} color={x === course.folder ? '#FFF' : colors.violet} />
                  <T style={{ fontFamily: fonts.semibold, color: x === course.folder ? '#FFF' : colors.lav[1] }}>{x}</T>
                </Pressable>
              ))}
            </View>
          ) : <T v="small">No folders yet. Make the first one below.</T>}
          <Input label="New folder" value={name} onChangeText={setName} placeholder="e.g. Madrasa courses" maxLength={60} />
          <Button title="Put in new folder" icon="folder-open-outline" loading={busy} disabled={!name.trim()} onPress={() => save(name.trim())} />
          {course.folder ? <Button title="Take out of folder" kind="ghost" onPress={() => save(null)} /> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

type FolderEdit = { mode: 'new' } | { mode: 'add' | 'rename'; name: string };

/** Make a folder, add courses to one, or rename one. Resolves with the folder name to open (null = stay), undefined = nothing changed. */
function FolderEditor({ edit, courses, folders, onClose }: { edit: FolderEdit | null; courses: SuperCourse[]; folders: string[]; onClose: (to?: string | null) => void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<FolderEdit | null>(null);
  if (edit !== key) { setKey(edit); setName(edit && edit.mode === 'rename' ? edit.name : ''); setPicked([]); }
  if (!edit) return null;
  const current = edit.mode === 'new' ? null : edit.name;
  const choices = courses.filter((c) => current === null || c.folder !== current).sort((a, b) => a.title.localeCompare(b.title));
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const target = edit.mode === 'add' ? edit.name : name.trim();
  const exists = edit.mode !== 'add' && target && folders.includes(target) && target !== current;
  const save = async () => {
    setBusy(true);
    try {
      if (edit.mode === 'rename') await api.put('/super/course-folders', { from: edit.name, to: target });
      else await api.post('/super/course-folders', { name: target, course_ids: picked });
      say(edit.mode === 'rename' ? 'Folder renamed.' : `${picked.length} course${picked.length === 1 ? '' : 's'} put in “${target}”.`);
      onClose(edit.mode === 'add' ? null : target);
    } catch (e) { err(e); } finally { setBusy(false); }
  };
  const title = edit.mode === 'new' ? 'New folder' : edit.mode === 'add' ? `Add courses to “${edit.name}”` : 'Rename folder';
  const ok = !!target && (edit.mode === 'rename' ? target !== edit.name : picked.length > 0);
  return (
    <Modal transparent animationType="fade" onRequestClose={() => onClose()}>
      <Pressable accessibilityLabel="Close" onPress={() => onClose()} style={{ flex: 1, backgroundColor: 'rgba(11,42,53,0.42)', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: '#FFF', borderRadius: 26, padding: 18, gap: 12, width: '100%', maxWidth: 460, maxHeight: '90%', alignSelf: 'center' }}>
          <Row><T v="h3" style={{ flex: 1 }} numberOfLines={2}>{title}</T>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => onClose()} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={20} color={colors.ink} /></Pressable>
          </Row>
          {edit.mode !== 'add' ? <Input label="Folder name" value={name} onChangeText={setName} placeholder="e.g. Madrasa courses" maxLength={60} /> : null}
          {exists ? <T v="small" style={{ color: colors.violet }}>A folder with this name already exists — the courses will be joined into it.</T> : null}
          {edit.mode !== 'rename' ? (
            <>
              <T v="small">Choose the courses to put in this folder{picked.length ? ` · ${picked.length} chosen` : ''}</T>
              <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 6 }}>
                {choices.length ? choices.map((c) => {
                  const on = picked.includes(c.id);
                  return (
                    <Pressable key={c.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => toggle(c.id)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: on ? '#F1EEFD' : colors.bg }}>
                      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.violet : colors.muted} />
                      <View style={{ flex: 1 }}>
                        <T numberOfLines={1} style={{ fontFamily: fonts.semibold }}>{c.title}</T>
                        <T v="small" numberOfLines={1}>{[c.folder ? `in ${c.folder}` : null, c.institution ? `by ${c.institution}` : null, c.status].filter(Boolean).join(' · ')}</T>
                      </View>
                    </Pressable>
                  );
                }) : <T v="small">All courses are already in this folder.</T>}
              </ScrollView>
            </>
          ) : null}
          <Button title={edit.mode === 'rename' ? 'Save name' : edit.mode === 'add' ? 'Add to folder' : 'Make folder'} icon="checkmark" loading={busy} disabled={!ok} onPress={save} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* ---------- Games ---------- */
type GameFilter = 'live' | 'draft' | 'deleted';
function GamesGrid() {
  const live = useApi<(HtmlGame & Bin)[]>('/super/games');
  const bin = useApi<(HtmlGame & Bin)[]>('/super/games?deleted=1');
  const sp = useLocalSearchParams<{ status?: string }>();
  const f: GameFilter = (['live', 'draft', 'deleted'] as const).find((x) => x === sp.status) ?? 'live';
  const setF = (x: GameFilter) => router.setParams({ status: x } as any);
  const all = live.data ?? [];
  const groups: Record<GameFilter, (HtmlGame & Bin)[]> = { live: all.filter((g) => g.status === 'live'), draft: all.filter((g) => g.status !== 'live'), deleted: bin.data ?? [] };
  const rows = groups[f];
  const reload = () => { live.reload(); bin.reload(); };
  const tints = [colors.lav, colors.butter, colors.mint, colors.pink, colors.sky];
  return (
    <>
      <Chips value={f} onChange={setF} options={[
        { key: 'live', label: `Published · ${groups.live.length}` }, { key: 'draft', label: `Not published · ${groups.draft.length}` }, { key: 'deleted', label: `Deleted · ${groups.deleted.length}` },
      ]} />
      {(live.loading && !live.data) ? <Loading /> : !rows.length ? <Empty text={f === 'deleted' ? 'The bin is empty.' : 'No games here.'} /> : (
        <Grid cols={GRID} gap={10}>
          {rows.map((g, i) => (
            <ContentCard key={g.id} tint={tints[i % tints.length]} icon="game-controller" image={g.thumbnail_url} title={g.title}
              meta={[g.mode === 'group' ? 'Group' : 'Solo', g.age_group, f === 'deleted' ? `deleted ${ago(g.deleted_at)}` : `${g.plays} plays`].filter(Boolean).join(' · ')}
              status={f === 'deleted' ? <StatusPill text="Deleted" tone="grey" /> : g.status === 'live' ? <StatusPill text="Published" tone="green" /> : <StatusPill text="Not published" tone="amber" />}
              onPress={f === 'deleted' ? undefined : () => router.push(`/super/games/${g.id}` as any)}
              bin={f === 'deleted' ? <BinActions name={g.title} onRestore={async () => { await api.post(`/super/games/${g.id}/restore`); reload(); }} onForever={async () => { await api.del(`/super/games/${g.id}/forever`); reload(); }} /> : undefined} />
          ))}
        </Grid>
      )}
    </>
  );
}

/* ---------- Activities: HTML / PDF activities per class, and children's work to check ---------- */
type ActFilter = 'live' | 'draft' | 'check' | 'deleted';
function ActivitiesGrid() {
  const live = useApi<Activity[]>('/super/activities');
  const bin = useApi<Activity[]>('/super/activities?deleted=1');
  const courses = useApi<SuperCourse[]>('/super/courses');
  const sp = useLocalSearchParams<{ status?: string }>();
  const f: ActFilter = (['live', 'draft', 'check', 'deleted'] as const).find((x) => x === sp.status) ?? 'live';
  const setF = (x: ActFilter) => router.setParams({ status: x } as any);
  const all = live.data ?? [];
  const groups = { live: all.filter((a) => a.status === 'live'), draft: all.filter((a) => a.status !== 'live'), deleted: bin.data ?? [] };
  const waiting = all.reduce((n, a) => n + (a.to_check ?? 0), 0);
  const reload = () => { live.reload(); bin.reload(); };
  const tints = [colors.pink, colors.lav, colors.mint, colors.butter, colors.sky];
  const names = new Map((courses.data ?? []).map((c) => [c.id, c.title]));
  const classesText = (ids?: number[]) => (!ids?.length ? 'Every class' : ids.length === 1 ? names.get(ids[0]) ?? '1 class' : `${ids.length} classes`);
  const rows = f === 'check' ? [] : groups[f];
  return (
    <>
      <Chips value={f} onChange={setF} options={[
        { key: 'live', label: `Published · ${groups.live.length}` }, { key: 'draft', label: `Drafts · ${groups.draft.length}` },
        { key: 'check', label: `To check · ${waiting}` }, { key: 'deleted', label: `Deleted · ${groups.deleted.length}` },
      ]} />
      {f === 'check' ? <ActivityChecking superUser onChanged={reload} /> : (live.loading && !live.data) ? <Loading /> : !rows.length ? <Empty text={f === 'deleted' ? 'The bin is empty.' : 'No activities here. Tap “+ Activity” to add one.'} /> : (
        <Grid cols={GRID} gap={10}>
          {rows.map((a, i) => (
            <ContentCard key={a.id} tint={tints[i % tints.length]} icon="color-palette" image={a.thumbnail_url} title={a.title}
              meta={[a.subject, [a.has_html ? 'HTML' : null, a.has_pdf ? 'PDF' : null].filter(Boolean).join(' + '), classesText(a.course_ids), f === 'deleted' && a.deleted_at ? `deleted ${ago(a.deleted_at)}` : a.to_check ? `${a.to_check} to check` : null].filter(Boolean).join(' · ')}
              status={f === 'deleted' ? <StatusPill text="Deleted" tone="grey" /> : a.status === 'live' ? <StatusPill text="Published" tone="green" /> : <StatusPill text="Draft" tone="amber" />}
              onPress={f === 'deleted' ? undefined : () => router.push(`/super/activities/${a.id}` as any)}
              bin={f === 'deleted' ? <Button title="Restore" kind="ghost" icon="arrow-undo" style={{ height: 36, alignSelf: 'flex-start' }} onPress={async () => { try { await api.post(`/super/activities/${a.id}/restore`); reload(); } catch (e) { err(e); } }} /> : undefined} />
          ))}
        </Grid>
      )}
    </>
  );
}

/* ---------- Resources: audio books and study tools ---------- */
type ResFilter = 'all' | ToolType | 'deleted';
function ResourcesGrid({ newType, onNewDone }: { newType: ToolType | null; onNewDone: () => void }) {
  const live = useApi<(StudyTool & Bin & { author?: string | null })[]>('/super/study-tools');
  const bin = useApi<(StudyTool & Bin)[]>('/super/study-tools?deleted=1');
  const [f, setF] = useState<ResFilter>('all');
  const [editing, setEditing] = useState<StudyTool | null>(null);
  const all = live.data ?? [];
  const types = Array.from(new Set([...Object.keys(toolLabels), ...all.map((t) => t.type)])).filter((k) => k !== 'slide' && k !== 'form');
  const rows = f === 'deleted' ? bin.data ?? [] : all.filter((t) => f === 'all' || t.type === f);
  const reload = () => { live.reload(); bin.reload(); };
  const sheetOpen = editing || newType;
  return (
    <>
      <Chips value={f} onChange={setF} options={[
        { key: 'all', label: `All · ${all.length}` },
        ...types.map((k) => ({ key: k as ResFilter, label: `${toolLabel(k)} · ${all.filter((t) => t.type === k).length}` })),
        { key: 'deleted', label: `Deleted · ${bin.data?.length ?? 0}` },
      ]} />
      {(live.loading && !live.data) ? <Loading /> : !rows.length ? <Empty text={f === 'deleted' ? 'The bin is empty.' : 'Nothing here yet. Tap Add resource.'} /> : (
        <Grid cols={GRID} gap={10}>
          {rows.map((t: any) => (
            <ContentCard key={t.id} tint={TOOL_TINT[t.type as ToolType] ?? colors.sky} icon={TOOL_ICON[t.type as ToolType] ?? 'document'} title={t.title}
              meta={[toolLabel(t.type), t.author, f === 'deleted' ? `deleted ${ago(t.deleted_at)}` : t.views ? `${t.views} opens` : null].filter(Boolean).join(' · ')}
              status={f === 'deleted' ? <StatusPill text="Deleted" tone="grey" /> : t.status === 'live' ? <StatusPill text="Published" tone="green" /> : <StatusPill text="Draft" tone="amber" />}
              onPress={f === 'deleted' ? undefined : () => setEditing(t)}
              bin={f === 'deleted' ? <BinActions name={t.title} onRestore={async () => { await api.post(`/super/study-tools/${t.id}/restore`); reload(); }} onForever={async () => { await api.del(`/super/study-tools/${t.id}/forever`); reload(); }} /> : undefined} />
          ))}
        </Grid>
      )}
      {sheetOpen ? (
        <ToolSheet tool={editing} defaultType={newType ?? (f !== 'all' && f !== 'deleted' ? f : 'audio')}
          onClose={() => { setEditing(null); onNewDone(); }} onSaved={() => { setEditing(null); onNewDone(); reload(); }}
          onDelete={editing ? async () => { try { await api.del(`/super/study-tools/${editing.id}`); setEditing(null); reload(); } catch (e) { err(e); } } : undefined} />
      ) : null}
    </>
  );
}
