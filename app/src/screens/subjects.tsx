// Student classroom structure (from the design): My Subjects → a subject's sections → the chapters in a section.
import React from 'react';
import { Image, Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ErrorBox, Grid, IconButton, Loading, Row, Screen, T } from '@/components/ui';
import { demoNote } from '@/components/kit';
import { AppTile, G, type Grad } from '@/components/kit2';
import { useApi } from '@/lib/useApi';
import { useBase } from '@/lib/useBase';
import { useLayout } from '@/lib/useLayout';
import { SECTIONS, defaultSection } from '@/lib/courseBuilder';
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
  if (lessons.some((l) => subjOf(c, l) === GENERAL)) list.push({ id: GENERAL, title: list.length ? 'General' : c.title, thumb: null });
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
          return s.thumb ? (
            <Pressable key={`s${s.id}`} accessibilityRole="button" accessibilityLabel={s.title} onPress={() => router.push(`${base}/courses/${c.id}/subject/${s.id}` as any)}
              style={{ height: 130, borderRadius: 22, backgroundColor: pale(g), alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Image source={{ uri: s.thumb }} style={{ width: 52, height: 52, borderRadius: 14 }} />
              <T numberOfLines={1} style={{ fontFamily: scriptFont(s.title), fontSize: 15 }}>{s.title}</T>
            </Pressable>
          ) : <AppTile key={`s${s.id}`} label={s.title} icon="book" g={g} tint={pale(g)} height={130} onPress={() => router.push(`${base}/courses/${c.id}/subject/${s.id}` as any)} />;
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

/** One subject: Live Class bar, then Textbook, Workbook, Audio Book, Materials, Class Test, Activities and Recordings. */
export function CourseSubjectScreen() {
  const base = useBase();
  const { id, sid, course, c, title, lessons } = useCourseSubject();
  if (course.loading && !c) return <Screen><Loading /></Screen>;
  if (!c) return <Screen><ErrorBox message={course.error ?? 'Not found'} onRetry={course.reload} /></Screen>;
  const live = c.items.find((i) => i.kind === 'live' && !i.done);
  const all = lessons.flatMap((l) => l.items);
  const open = (key: string, label: string) => () => {
    const n = all.filter((i) => secOf(i) === key).length;
    if (!n) return demoNote(`No ${label} here yet.`);
    router.push(`${base}/courses/${id}/subject/${sid}/${key}` as any);
  };
  const tiles = SECTIONS.filter((s) => s.key !== 'recordings');
  const rec = SECTIONS.find((s) => s.key === 'recordings')!;
  return (
    <Screen>
      <TitleBar title={title} onBack={goBack(`${base}/classroom`)} />
      {live ? <View style={{ marginBottom: 14 }}><LiveBar label="Live Class" onPress={() => router.push(`${base}/live` as any)} /></View> : null}
      <Grid cols={{ phone: 2, tablet: 3, desktop: 4 }} gap={12}>
        {tiles.map((s) => {
          const g = SECTION_GRAD[s.key] ?? G.blue;
          const n = all.filter((i) => secOf(i) === s.key).length;
          return <AppTile key={s.key} label={s.label} icon={s.icon as any} g={g} tint={pale(g)} height={130} badge={n || undefined} onPress={open(s.key, s.label)} />;
        })}
      </Grid>
      <Pressable accessibilityRole="button" accessibilityLabel={rec.label} onPress={open(rec.key, rec.label)}
        style={{ marginTop: 2, height: 96, borderRadius: 22, backgroundColor: pale(G.pink), flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <LinearGradient colors={G.pink as unknown as [string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 52, height: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="videocam" size={26} color="#FFF" />
        </LinearGradient>
        <T style={{ fontFamily: fonts.semibold, fontSize: 20 }}>{rec.label}</T>
      </Pressable>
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
