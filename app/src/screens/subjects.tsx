// Student classroom structure (from the design): My Subjects → a subject's sections → the chapters in a section.
import React from 'react';
import { Image, Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ErrorBox, Grid, IconButton, Loading, Row, Screen, T } from '@/components/ui';
import { demoNote } from '@/components/kit';
import { G, type Grad } from '@/components/kit2';
import { useApi } from '@/lib/useApi';
import { useBase } from '@/lib/useBase';
import { useLayout } from '@/lib/useLayout';
import { SECTIONS, defaultSection, kindLabel } from '@/lib/courseBuilder';
import Svg, { Circle } from 'react-native-svg';
import { StatusChip, type WorkbookRow } from './workbooks';
import type { CourseDetail, CourseItem, CourseLessonRow } from '@/lib/types';
import { colors, fonts, scriptFont } from '@/theme/tokens';

export const GENERAL = 0;
const secOf = (i: CourseItem) => i.section ?? defaultSection(i.kind);
const subjOf = (c: CourseDetail, l: CourseLessonRow) => (l.subject_id && c.subjects?.some((s) => s.id === l.subject_id) ? l.subject_id : GENERAL);

/* ---------- colours of the design ---------- */
const PALE: Record<string, string> = {
  [G.green[1]]: '#E9F8EF', [G.blue[1]]: '#EAF2FF', [G.orange[1]]: '#FFF4E0', [G.pink[1]]: '#FDEDF5', [G.purple[1]]: '#F3ECFE',
  [G.teal[1]]: '#E6F5F6', [G.coral[1]]: '#FFEDEA', [G.indigo[1]]: '#EDF0FF', [G.lime[1]]: '#EFF9E6', [G.violet[1]]: '#EFEBFF',
};
export const pale = (g: Grad) => PALE[g[1]] ?? '#FFF';
const BY_NAME: [RegExp, Grad][] = [
  [/quran|qur'?an|قرآن|tajweed|thajweed|hifz|tahfeez/i, G.green], [/arab|عرب|لغة/i, G.blue], [/fiqh|فقه/i, G.orange],
  [/akhlaq|adab|أخلاق/i, G.pink], [/seerah|sira|سيرة|history|thareekh|tarikh/i, G.purple], [/aqeed|aqid|tawheed|توحيد|عقيدة/i, G.teal],
  [/dua|dhikr|adhkar|adkar|duas/i, G.coral], [/english|malayalam|urdu/i, G.indigo],
];
const CYCLE: Grad[] = [G.blue, G.orange, G.pink, G.green, G.purple, G.teal, G.coral];
export const subjectGrad = (title: string, i: number): Grad => BY_NAME.find(([re]) => re.test(title))?.[1] ?? CYCLE[i % CYCLE.length];

const SECTION_GRAD: Record<string, Grad> = {
  textbook: G.blue, workbook: G.orange, audio: G.coral, materials: G.green, test: G.purple, activities: G.blue, recordings: G.pink,
};

/** The teal "Live Now · Join" bar of the design. */
export function LiveBar({ label, onPress, button = 'Join' }: { label: string; onPress: () => void; button?: string }) {
  return (
    <LinearGradient colors={['#0E8F76', '#2FCFA6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ borderRadius: 24, paddingVertical: 12, paddingLeft: 18, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: '#FF4D5E' }} />
      <T numberOfLines={1} style={{ flex: 1, color: '#FFF', fontFamily: fonts.semibold, fontSize: 18 }}>{label}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={button} onPress={onPress}
        style={{ height: 44, borderRadius: 22, backgroundColor: '#FFF', paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="videocam" size={18} color="#0E8F76" />
        <T style={{ fontFamily: fonts.semibold, color: '#0E8F76', fontSize: 16 }}>{button}</T>
      </Pressable>
    </LinearGradient>
  );
}

/** The subjects of a course as tiles (a course without subjects shows as one tile). */
export function courseSubjects(c: CourseDetail) {
  const lessons = c.lessons ?? [];
  const list = (c.subjects ?? []).map((s) => ({ id: s.id, title: s.title, thumb: s.thumbnail_url ?? null }));
  if (lessons.some((l) => subjOf(c, l) === GENERAL && !l.resources)) list.push({ id: GENERAL, title: list.length ? 'General' : c.title, thumb: null });
  return list;
}

/** "My Subjects": a subject tile per course subject (used on Classroom and the course page). */
export function SubjectTiles({ c, extra }: { c: CourseDetail; extra?: React.ReactNode[] }) {
  const base = useBase();
  const subs = courseSubjects(c);
  return (
    <Grid cols={{ phone: 2, tablet: 3, desktop: 4 }} gap={12}>
      {[
        ...subs.map((s, i) => {
          const g = subjectGrad(s.title, i);
          const v = pct(progressOf(chapters((c.lessons ?? []).filter((l) => subjOf(c, l) === s.id))));
          return (
            <Pressable key={`s${s.id}`} accessibilityRole="button" accessibilityLabel={`${s.title}, ${v}% done`} onPress={() => router.push(`${base}/courses/${c.id}/subject/${s.id}` as any)}
              style={({ pressed }) => ({ height: 130, borderRadius: 22, backgroundColor: pale(g), alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed ? 0.85 : 1, paddingHorizontal: 8 })}>
              {s.thumb ? <Image source={{ uri: s.thumb }} style={{ width: 46, height: 46, borderRadius: 14 }} />
                : <LinearGradient colors={g as unknown as [string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="book" size={22} color="#FFF" /></LinearGradient>}
              <T numberOfLines={1} style={{ fontFamily: scriptFont(s.title), fontSize: 14, color: colors.ink }}>{s.title}</T>
              {/* Small progress line: how much of this subject is learned. */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, width: '70%' }}>
                <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(16,48,58,0.08)', overflow: 'hidden' }}><View style={{ width: `${v}%`, height: 4, backgroundColor: g[1] }} /></View>
                <T style={{ fontSize: 10, fontFamily: fonts.semibold, color: colors.muted }}>{v}%</T>
              </View>
            </Pressable>
          );
        }),
        ...(extra ?? []),
      ]}
    </Grid>
  );
}

/** Course page: the same subject tiles under a heading. */
export function SubjectGrid({ c }: { c: CourseDetail }) {
  return (
    <View style={{ gap: 10 }}>
      <T style={{ fontFamily: fonts.semibold, fontSize: 18, letterSpacing: 1, textAlign: 'center' }}>MY SUBJECTS</T>
      <SubjectTiles c={c} />
    </View>
  );
}

function useCourseSubject() {
  const { id, sid } = useLocalSearchParams<{ id: string; sid: string }>();
  const course = useApi<CourseDetail>(`/courses/${id}`);
  const c = course.data;
  const sidN = Number(sid) || GENERAL;
  const subject = c?.subjects?.find((s) => s.id === sidN);
  const lessons = c ? (c.lessons ?? []).filter((l) => subjOf(c, l) === sidN) : [];
  const title = subject?.title ?? (c && c.subjects?.length ? 'General' : c?.title ?? '');
  return { id, sid: sidN, course, c, title, lessons };
}

/** Back arrow + big title, as in the design. */
function TitleBar({ title, onBack }: { title: string; onBack: () => void }) {
  const { device } = useLayout();
  return (
    <Row gap={12} style={{ minHeight: 60, marginBottom: 14 }}>
      {/* Phones already show the app's back button above. */}
      {device === 'phone' ? null : <IconButton name="arrow-back" label="Back" size={46} onPress={onBack} />}
      <T numberOfLines={2} style={{ flex: 1, fontFamily: scriptFont(title), fontSize: 28, lineHeight: 38, color: colors.ink }}>{title}</T>
    </Row>
  );
}
/** "03 – My School"; a title that already starts with its number keeps it. */
const chapterName = (i: number, t: string) => (/^\s*\d+\s*[–—\-.:)]/.test(t) ? t.trim() : `${String(i + 1).padStart(2, '0')} – ${t}`);
const goBack = (fallback: string) => () => (router.canGoBack() ? router.back() : router.replace(fallback as any));

/* ---------- progress, small ---------- */
type Prog = { done: number; total: number; pending: number };
export const chapters = (ls: CourseLessonRow[]) => ls.filter((l) => !l.resources);
export function progressOf(ls: CourseLessonRow[]): Prog {
  const items = ls.flatMap((l) => l.items.filter((i) => i.kind !== 'live'));
  return { done: items.filter((i) => i.done).length, total: items.length, pending: ls.reduce((n, l) => n + (l.tests ?? []).filter((t) => !t.done).length + l.items.filter((i) => i.kind === 'test' && !i.done).length, 0) };
}
const pct = (p: Prog) => (p.total ? Math.round((p.done * 100) / p.total) : 0);

/** A small ring with the percentage inside. */
export function Ring({ value, size = 44, color = colors.violet, track = '#E6E1FA' }: { value: number; size?: number; color?: string; track?: string }) {
  const sw = Math.max(4, Math.round(size / 9));
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={`${value}% done`}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={sw} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={sw} fill="none" strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <T style={{ fontFamily: fonts.semibold, fontSize: Math.max(10, size / 4), color: colors.ink }}>{value}%</T>
    </View>
  );
}

/** One slim line: ring · "12 of 30 learned · 18 left" · tests pending. */
export function ProgressStrip({ p, label = 'learned' }: { p: Prog; label?: string }) {
  const v = pct(p);
  return (
    <View style={{ borderRadius: 20, backgroundColor: '#FFF', paddingVertical: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
      <Ring value={v} size={46} color={v >= 100 ? colors.green : colors.violet} />
      <View style={{ flex: 1, gap: 6 }}>
        <T numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 14 }}>{p.done} of {p.total} {label}{p.total > p.done ? ` · ${p.total - p.done} left` : ' · all done'}</T>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: '#E6E1FA', overflow: 'hidden' }}><View style={{ width: `${v}%`, height: 6, backgroundColor: v >= 100 ? colors.green : colors.violet }} /></View>
      </View>
      {p.pending ? <PendingChip n={p.pending} /> : null}
    </View>
  );
}
export function PendingChip({ n }: { n: number }) {
  return (
    <View style={{ backgroundColor: '#FFE9D6', borderRadius: 12, paddingHorizontal: 8, height: 24, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name="alert-circle" size={13} color="#C2410C" />
      <T style={{ fontSize: 11, fontFamily: fonts.semibold, color: '#C2410C' }}>{n} test{n === 1 ? '' : 's'} pending</T>
    </View>
  );
}

/* ---------- items ---------- */
const ITEM_ICON: Record<string, string> = { textbook: 'book', workbook: 'pencil', audio: 'headset', materials: 'document-text', test: 'checkmark-circle', activities: 'game-controller', recordings: 'videocam' };
const KIND_ICON: Record<string, string> = { pdf: 'document-text', video: 'play-circle', audio: 'headset', html: 'game-controller', note: 'reader', image: 'image', link: 'link', test: 'checkmark-circle', live: 'videocam' };
const itemLabel = (i: CourseItem) => (i.section ? SECTIONS.find((s) => s.key === i.section)?.label : null) ?? kindLabel(i.kind);
const itemIcon = (i: CourseItem) => (i.section ? ITEM_ICON[i.section] : null) ?? KIND_ICON[i.kind] ?? 'document';
const itemGrad = (i: CourseItem): Grad => SECTION_GRAD[secOf(i)] ?? G.blue;

/** Book-wide (or class-wide) games, questions and exams as a row of tiles. */
export function ResourceTiles({ c, lessons }: { c: CourseDetail; lessons: CourseLessonRow[] }) {
  const base = useBase();
  const items = lessons.filter((l) => l.resources).flatMap((l) => l.items.map((it) => ({ l, it })));
  if (!items.length) return null;
  return (
    <Grid cols={{ phone: 3, tablet: 4, desktop: 6 }} gap={10}>
      {items.map(({ l, it }) => {
        const g = itemGrad(it);
        return (
          <Pressable key={it.id} accessibilityRole="button" accessibilityLabel={it.title} onPress={() => (l.locked ? demoNote('This opens after the free trial.') : router.push(`${base}/courses/${c.id}/play?lesson=${l.id}&item=${it.id}` as any))}
            style={{ height: 96, borderRadius: 20, backgroundColor: pale(g), alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6 }}>
            <LinearGradient colors={g as unknown as [string, string]} style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={itemIcon(it) as any} size={19} color="#FFF" />
            </LinearGradient>
            <T numberOfLines={2} style={{ fontFamily: scriptFont(it.title), fontSize: 12, textAlign: 'center' }}>{it.title}</T>
            {it.done ? <View style={{ position: 'absolute', right: 6, top: 6 }}><Ionicons name="checkmark-circle" size={16} color={colors.green} /></View> : null}
          </Pressable>
        );
      })}
    </Grid>
  );
}

/** One subject: progress, book-wide resources, then every chapter (all open, with their own progress). */
export function CourseSubjectScreen() {
  const base = useBase();
  const { id, sid, course, c, title, lessons } = useCourseSubject();
  if (course.loading && !c) return <Screen><Loading /></Screen>;
  if (!c) return <Screen><ErrorBox message={course.error ?? 'Not found'} onRetry={course.reload} /></Screen>;
  const live = c.items.find((i) => i.kind === 'live' && !i.done);
  const chs = chapters(lessons);
  const firstOpen = chs.findIndex((l) => !l.items.every((x) => x.done) || (l.tests ?? []).some((t) => !t.done));
  return (
    <Screen>
      <TitleBar title={title} onBack={goBack(`${base}/classroom`)} />
      {live ? <View style={{ marginBottom: 14 }}><LiveBar label="Live Class" onPress={() => router.push(`${base}/live` as any)} /></View> : null}
      <ProgressStrip p={progressOf(chs)} />
      <ResourceTiles c={c} lessons={lessons} />
      <T style={{ fontFamily: fonts.semibold, fontSize: 16, marginTop: 6, marginBottom: 8 }}>Chapters</T>
      {!chs.length ? <T v="small">Chapters coming soon.</T> : null}
      <View style={{ gap: 10 }}>
        {chs.map((l, i) => {
          const p = progressOf([l]);
          const v = pct(p);
          const done = p.total > 0 && v >= 100 && !p.pending;
          const current = i === firstOpen;
          return (
            <Pressable key={l.id} accessibilityRole="button" accessibilityLabel={`${chapterName(i, l.title)}, ${v}% done`}
              onPress={() => (l.locked ? demoNote('This opens after the free trial. Ask your madrasa office or Noon Learn to unlock it.') : router.push(`${base}/courses/${id}/subject/${sid}/lesson/${l.id}` as any))}
              style={{ minHeight: 76, borderRadius: 20, backgroundColor: current ? '#EEF3FF' : '#FFF', borderWidth: current ? 1.5 : 0, borderColor: '#BFD3FB', paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14,
                shadowColor: '#10303A', shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? '#2DBE60' : '#FFF4D6', borderWidth: done ? 0 : 2, borderColor: '#F2C94C' }}>
                {done ? <Ionicons name="checkmark" size={22} color="#FFF" /> : <T style={{ fontFamily: fonts.semibold, color: '#A16207', fontSize: 16 }}>{i + 1}</T>}
              </View>
              <View style={{ flex: 1, gap: 5 }}>
                <T style={{ fontFamily: scriptFont(l.title), fontSize: 17, color: colors.ink }} numberOfLines={2}>{l.title}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1, maxWidth: 160, height: 5, borderRadius: 3, backgroundColor: '#E6E1FA', overflow: 'hidden' }}><View style={{ width: `${v}%`, height: 5, backgroundColor: v >= 100 ? colors.green : colors.violet }} /></View>
                  <T v="small" style={{ fontSize: 11 }}>{p.total ? `${p.done}/${p.total}` : 'Coming soon'}</T>
                  {p.pending ? <PendingChip n={p.pending} /> : null}
                </View>
              </View>
              {l.locked ? <Ionicons name="lock-closed" size={18} color={colors.faint} /> : <Ionicons name={current ? 'play-circle' : 'chevron-forward'} size={current ? 28 : 20} color={current ? '#2F6FE4' : colors.faint} />}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

/** One chapter: its progress, Take Exam, then everything in it (textbook, workbook, audio, notes, video…). */
export function CourseLessonScreen() {
  const base = useBase();
  const { lid } = useLocalSearchParams<{ lid: string }>();
  const { id, course, c, title } = useCourseSubject();
  const wb = useApi<{ items: WorkbookRow[] }>('/me/workbooks');
  if (course.loading && !c) return <Screen><Loading /></Screen>;
  if (!c) return <Screen><ErrorBox message={course.error ?? 'Not found'} onRetry={course.reload} /></Screen>;
  const l = (c.lessons ?? []).find((x) => String(x.id) === lid);
  if (!l) return <Screen><ErrorBox message="This chapter was not found." /></Screen>;
  const open = (it: CourseItem) => (l.locked ? demoNote('This opens after the free trial.') : router.push(`${base}/courses/${id}/play?lesson=${l.id}&item=${it.id}` as any));
  const exams = l.items.filter((i) => i.kind === 'test');
  const rest = l.items.filter((i) => i.kind !== 'test');
  const pendingTests = (l.tests ?? []).filter((t) => !t.done);
  return (
    <Screen>
      <T v="small" style={{ marginBottom: -6 }}>{title}</T>
      <TitleBar title={l.title} onBack={goBack(`${base}/classroom`)} />
      <ProgressStrip p={progressOf([l])} />
      {exams.map((it) => (
        <Pressable key={it.id} accessibilityRole="button" accessibilityLabel={`Take exam: ${it.title}`} onPress={() => open(it)} style={{ marginBottom: 12, borderRadius: 20, overflow: 'hidden' }}>
          <LinearGradient colors={['#1F6FB2', '#3C9BE0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={it.done ? 'checkmark-done' : 'help-circle'} size={24} color="#FFF" /></View>
            <View style={{ flex: 1 }}>
              <T style={{ color: '#FFF', fontFamily: fonts.semibold, fontSize: 17 }}>{it.done ? 'Exam done' : 'Take Exam'}</T>
              <T style={{ color: '#DCEBFA', fontSize: 12 }} numberOfLines={1}>{it.title}{it.meta ? ` · ${it.meta}` : ''}</T>
            </View>
            <Ionicons name="chevron-forward" size={22} color="#FFF" />
          </LinearGradient>
        </Pressable>
      ))}
      {pendingTests.length ? (
        <View style={{ marginBottom: 12, borderRadius: 16, backgroundColor: '#FFF4E8', padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="clipboard-outline" size={20} color="#C2410C" />
          <T style={{ flex: 1, color: '#9A3412', fontSize: 13 }}>Assessment pending: {pendingTests.map((t) => t.title).join(', ')}. Your teacher will add the mark.</T>
        </View>
      ) : null}
      <T style={{ fontFamily: fonts.semibold, fontSize: 16, marginBottom: 8 }}>Contents</T>
      {!rest.length && !exams.length ? <T v="small">Nothing in this chapter yet.</T> : null}
      <View style={{ gap: 10 }}>
        {rest.map((it) => {
          const g = itemGrad(it);
          const w = it.kind === 'html' ? wb.data?.items.find((x) => x.item_id === it.id) : undefined;
          return (
            <Pressable key={it.id} accessibilityRole="button" accessibilityLabel={`${itemLabel(it)}: ${it.title}`} onPress={() => open(it)}
              style={{ minHeight: 70, borderRadius: 20, backgroundColor: '#FFF', paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14,
                shadowColor: '#10303A', shadowOpacity: 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } }}>
              <LinearGradient colors={g as unknown as [string, string]} style={{ width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={itemIcon(it) as any} size={21} color="#FFF" />
              </LinearGradient>
              <View style={{ flex: 1, gap: 3 }}>
                <T style={{ fontFamily: scriptFont(it.title), fontSize: 16 }} numberOfLines={2}>{it.title}</T>
                <T v="small" numberOfLines={1}>{itemLabel(it)}{it.meta ? ` · ${it.meta}` : ''}</T>
                {w ? <Row gap={8}><StatusChip status={w.status} />{w.percent != null ? <T v="small">{w.marks_obtained}/{w.marks_out_of}</T> : null}</Row> : null}
              </View>
              {it.done ? <Ionicons name="checkmark-circle" size={24} color={colors.green} /> : <Ionicons name="chevron-forward" size={20} color={colors.faint} />}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

/** One section (e.g. Textbook): chapters as done / current / locked; Materials are grouped by folder. */
export function CourseSectionScreen() {
  const base = useBase();
  const { section } = useLocalSearchParams<{ section: string }>();
  const { id, sid, course, c, title, lessons } = useCourseSubject();
  const wb = useApi<{ items: WorkbookRow[] }>(section === 'workbook' ? '/me/workbooks' : null);
  if (course.loading && !c) return <Screen><Loading /></Screen>;
  if (!c) return <Screen><ErrorBox message={course.error ?? 'Not found'} onRetry={course.reload} /></Screen>;
  const meta = SECTIONS.find((s) => s.key === section);
  const head = `${title} | ${meta?.label ?? ''}`;
  const back = goBack(`${base}/courses/${id}/subject/${sid}`);
  const rows = lessons.map((l) => ({ l, items: l.items.filter((i) => secOf(i) === section) })).filter((r) => r.items.length);
  const open = (l: CourseLessonRow, it: CourseItem) => router.push(`${base}/courses/${id}/play?lesson=${l.id}&item=${it.id}` as any);

  if (section === 'materials') {
    const folders = new Map<string, { l: CourseLessonRow; it: CourseItem }[]>();
    rows.forEach((r) => r.items.forEach((it) => { const k = it.folder?.trim() || 'Other'; folders.set(k, [...(folders.get(k) ?? []), { l: r.l, it }]); }));
    return (
      <Screen>
        <TitleBar title={head} onBack={back} />
        {!folders.size ? <T v="small">Nothing here yet.</T> : null}
        <View style={{ gap: 18 }}>
          {[...folders.entries()].map(([name, list]) => (
            <View key={name} style={{ gap: 10 }}>
              <Row gap={10}>
                <LinearGradient colors={G.green as unknown as [string, string]} style={{ width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="folder" size={18} color="#FFF" /></LinearGradient>
                <T v="h3">{name}</T><T v="small">{list.length}</T>
              </Row>
              {list.map(({ l, it }) => (
                <Pressable key={it.id} accessibilityRole="button" onPress={() => (l.locked ? demoNote('This opens after the free trial.') : open(l, it))}
                  style={{ minHeight: 64, borderRadius: 20, backgroundColor: '#FFF', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <Ionicons name={it.kind === 'audio' ? 'musical-notes' : it.kind === 'pdf' ? 'document-text' : it.kind === 'video' ? 'play-circle' : it.kind === 'html' ? 'globe-outline' : 'document'} size={24} color={G.green[1]} />
                  <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold, fontSize: 16 }} numberOfLines={2}>{it.title}</T><T v="small">{l.title}</T></View>
                  {it.done ? <Ionicons name="checkmark-circle" size={24} color={colors.green} /> : null}
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      </Screen>
    );
  }

  // Chapters open one after another: done ✓, the current one ▶, the rest stay locked until it is done.
  const firstOpen = rows.findIndex((r) => !r.items.every((x) => x.done));
  return (
    <Screen>
      <TitleBar title={head} onBack={back} />
      {!rows.length ? <T v="small">Nothing here yet.</T> : null}
      <View style={{ gap: 12 }}>
        {rows.map((r, i) => {
          const done = r.items.every((x) => x.done);
          const current = i === firstOpen;
          const shut = !!r.l.locked || (!done && !current);
          const w = section === 'workbook' ? wb.data?.items.find((x) => x.item_id != null && r.items.some((it) => it.id === x.item_id)) : undefined;
          return (
            <Pressable key={r.l.id} accessibilityRole="button" accessibilityLabel={`${chapterName(i, r.l.title)}${done ? ', done' : shut ? ', locked' : ''}`}
              onPress={() => (shut ? demoNote(r.l.locked ? 'This opens after the free trial. Ask your madrasa office or Noon Learn to unlock it.' : 'Finish the chapter before this one first.') : open(r.l, r.items[0]))}
              style={{ minHeight: 84, borderRadius: 22, backgroundColor: current ? '#E4EEFF' : '#FFF', paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 16,
                shadowColor: '#10303A', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }}>
              <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? '#2DBE60' : current ? '#2F6FE4' : '#A9B4BA' }}>
                <Ionicons name={done ? 'checkmark' : current ? 'play' : 'lock-closed'} size={22} color="#FFF" />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <T style={{ fontFamily: scriptFont(r.l.title), fontSize: 20, color: colors.ink }} numberOfLines={2}>{chapterName(i, r.l.title)}</T>
                {w ? <Row gap={8}><StatusChip status={w.status} />{w.percent != null ? <T v="small">{w.marks_obtained}/{w.marks_out_of}</T> : null}</Row> : null}
                {w?.comment ? <T v="small" style={{ fontStyle: 'italic' }}>“{w.comment}”</T> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}
