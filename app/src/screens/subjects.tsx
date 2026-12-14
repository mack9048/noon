import React from 'react';
import { Image, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, ErrorBox, Header, Loading, Pill, Row, Screen, T } from '@/components/ui';
import { demoNote } from '@/components/kit';
import { useApi } from '@/lib/useApi';
import { useBase } from '@/lib/useBase';
import { SECTIONS, defaultSection } from '@/lib/courseBuilder';
import { StatusChip, type WorkbookRow } from './workbooks';
import type { CourseDetail, CourseItem, CourseLessonRow } from '@/lib/types';
import { colors, fonts } from '@/theme/tokens';

const GENERAL = 0;
const secOf = (i: CourseItem) => i.section ?? defaultSection(i.kind);
const subjOf = (c: CourseDetail, l: CourseLessonRow) => (l.subject_id && c.subjects?.some((s) => s.id === l.subject_id) ? l.subject_id : GENERAL);

/** "My Classroom": one tile per subject. */
export function SubjectGrid({ c }: { c: CourseDetail }) {
  const base = useBase();
  const lessons = c.lessons ?? [];
  const subs = [...(c.subjects ?? []).map((s) => ({ id: s.id, title: s.title, thumb: s.thumbnail_url })), ...(lessons.some((l) => subjOf(c, l) === GENERAL) ? [{ id: GENERAL, title: 'General', thumb: null }] : [])];
  const tints = [colors.lav, colors.mint, colors.sky, colors.pink, colors.butter];
  return (
    <View style={{ gap: 10 }}>
      <T v="h2">My Classroom</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {subs.map((s, i) => {
          const ls = lessons.filter((l) => subjOf(c, l) === s.id);
          const items = ls.flatMap((l) => l.items);
          const done = items.filter((x) => x.done).length;
          const tint = tints[i % tints.length];
          return (
            <Card key={s.id} onPress={() => router.push(`${base}/courses/${c.id}/subject/${s.id}` as any)} style={{ width: '47%', flexGrow: 1, minHeight: 112, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              {s.thumb ? <Image source={{ uri: s.thumb }} style={{ width: 44, height: 44, borderRadius: 12 }} accessibilityLabel={s.title} /> : <Ionicons name="book" size={30} color={tint[1]} />}
              <T style={{ fontFamily: fonts.semibold, textAlign: 'center' }} numberOfLines={2}>{s.title}</T>
              <T v="small">{items.length ? `${done}/${items.length} done` : 'Coming soon'}</T>
            </Card>
          );
        })}
      </View>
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
  return { id, sid: sidN, course, c, title: subject?.title ?? 'General', lessons };
}

/** One subject: tiles for Textbook, Workbook, Audio Book, Materials, Class Test, Activities, Recordings. */
export function CourseSubjectScreen() {
  const base = useBase();
  const { id, sid, course, c, title, lessons } = useCourseSubject();
  if (course.loading && !c) return <Screen><Loading /></Screen>;
  if (!c) return <Screen><ErrorBox message={course.error ?? 'Not found'} onRetry={course.reload} /></Screen>;
  const live = c.items.find((i) => i.kind === 'live' && !i.done);
  const all = lessons.flatMap((l) => l.items);
  return (
    <Screen>
      <Header back title={title} subtitle={c.title} />
      {live ? (
        <Card tint={colors.pink[0]} onPress={() => router.push(`${base}/live` as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <Ionicons name="videocam" size={24} color={colors.pink[1]} />
          <View style={{ flex: 1 }}><T v="label" style={{ color: colors.pink[1] }}>LIVE CLASS</T><T v="h3">{live.title}</T></View>
          <Pill text="Join" />
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {SECTIONS.map((s) => {
          const n = all.filter((i) => secOf(i) === s.key).length;
          return (
            <Card key={s.key} onPress={() => (n ? router.push(`${base}/courses/${id}/subject/${sid}/${s.key}` as any) : demoNote(`No ${s.label} yet.`))}
              style={{ width: '47%', flexGrow: 1, minHeight: 100, alignItems: 'center', justifyContent: 'center', gap: 6, opacity: n ? 1 : 0.55 }}>
              <Ionicons name={s.icon as any} size={28} color={colors.violet} />
              <T style={{ fontFamily: fonts.semibold, textAlign: 'center' }}>{s.label}</T>
              <T v="small">{n ? `${n} item${n === 1 ? '' : 's'}` : 'Nothing yet'}</T>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

/** One section (e.g. Textbook): chapters with done / current / locked; Materials are grouped by folder. */
export function CourseSectionScreen() {
  const base = useBase();
  const { section } = useLocalSearchParams<{ section: string }>();
  const { id, course, c, title, lessons } = useCourseSubject();
  const wb = useApi<{ items: WorkbookRow[] }>('/me/workbooks');
  if (course.loading && !c) return <Screen><Loading /></Screen>;
  if (!c) return <Screen><ErrorBox message={course.error ?? 'Not found'} onRetry={course.reload} /></Screen>;
  const meta = SECTIONS.find((s) => s.key === section);
  const rows = lessons.map((l) => ({ l, items: l.items.filter((i) => secOf(i) === section) })).filter((r) => r.items.length);
  const firstOpen = rows.findIndex((r) => !r.l.locked && !r.items.every((i) => i.done));
  const open = (l: CourseLessonRow, it: CourseItem) => {
    if (l.locked) return demoNote('This lesson opens after the free trial. Ask your madrasa office or Noon Learn to unlock it.');
    router.push(`${base}/courses/${id}/play?lesson=${l.id}&item=${it.id}` as any);
  };

  if (section === 'materials') {
    const folders = new Map<string, { l: CourseLessonRow; it: CourseItem }[]>();
    rows.forEach((r) => r.items.forEach((it) => { const k = it.folder?.trim() || 'Other'; folders.set(k, [...(folders.get(k) ?? []), { l: r.l, it }]); }));
    return (
      <Screen>
        <Header back title="Materials" subtitle={title} />
        {!folders.size ? <T v="small">Nothing here yet.</T> : null}
        <View style={{ gap: 16 }}>
          {[...folders.entries()].map(([name, list]) => (
            <View key={name} style={{ gap: 8 }}>
              <Row gap={8}><Ionicons name="folder-open" size={18} color={colors.violet} /><T v="h3">{name}</T></Row>
              {list.map(({ l, it }) => (
                <Card key={it.id} onPress={() => open(l, it)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Ionicons name={it.kind === 'audio' ? 'musical-notes' : it.kind === 'pdf' ? 'document-text' : it.kind === 'video' ? 'play-circle' : 'document'} size={22} color={colors.violet} />
                  <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold }} numberOfLines={2}>{it.title}</T><T v="small">{l.title}</T></View>
                  {it.done ? <Ionicons name="checkmark-circle" size={24} color={colors.green} /> : null}
                </Card>
              ))}
            </View>
          ))}
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header back title={meta?.label ?? 'Section'} subtitle={title} />
      {!rows.length ? <T v="small">Nothing here yet.</T> : null}
      <View style={{ gap: 8 }}>
        {rows.map((r, i) => {
          const done = r.items.every((x) => x.done);
          const shut = !!r.l.locked;
          const current = i === firstOpen;
          return (
            <Card key={r.l.id} onPress={() => open(r.l, r.items[0])} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderWidth: current ? 2 : 0, borderColor: colors.violet }}>
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: done ? colors.mint[0] : shut ? '#EEF3F5' : colors.lav[0], alignItems: 'center', justifyContent: 'center' }}>
                {done ? <Ionicons name="checkmark" size={18} color={colors.mint[1]} /> : <T style={{ fontFamily: fonts.semibold, color: shut ? colors.muted : colors.lav[1] }}>{String(i + 1).padStart(2, '0')}</T>}
              </View>
              <View style={{ flex: 1 }}>
                <T style={{ fontFamily: fonts.semibold }} numberOfLines={2}>{r.l.title}</T>
                <T v="small">{r.items.length} item{r.items.length === 1 ? '' : 's'}{done ? ' · Done' : current ? ' · Continue here' : ''}</T>
                {section === 'workbook' ? (() => {
                  const w = wb.data?.items.find((x) => x.item_id != null && r.items.some((it) => it.id === x.item_id));
                  return w ? <View style={{ marginTop: 4, gap: 2 }}><View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><StatusChip status={w.status} />{w.percent != null ? <T v="small">{w.marks_obtained}/{w.marks_out_of}</T> : null}</View>{w.comment ? <T v="small" style={{ fontStyle: 'italic' }}>“{w.comment}”</T> : null}</View> : null;
                })() : null}
              </View>
              {shut ? <Ionicons name="lock-closed-outline" size={16} color={colors.muted} /> : <Ionicons name={done ? 'checkmark-circle' : 'play-circle'} size={26} color={done ? colors.green : colors.violet} />}
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}
