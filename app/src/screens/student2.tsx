// Student screens from the second design round: Classroom, Class done, Explore,
// Profile hub, Bio and Performance.
import React, { useEffect, useState } from 'react';
import { Linking, Modal, Platform, Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, Grid, IconButton, IconTile, Row, Screen, T } from '@/components/ui';
import { confirmBox } from '@/lib/dialog';
import { changeMyPhoto } from '@/lib/myPhoto';
import { Tabs, demoNote } from '@/components/kit';
import { WorkbookResults } from './workbooks';
import { LiveBar, ResourceTiles, SubjectTiles, pale } from './subjects';
import { Loading } from '@/components/ui';
import { AppTile, DetailRows, G, HeroHeader, MiniStat, OverlapCard, Panel, Select, TileRows } from '@/components/kit2';
import { BrandRow } from './home';
import { CourseLogo } from '@/components/CourseLogo';
import { useApi } from '@/lib/useApi';
import { useBase } from '@/lib/useBase';
import { useAuth } from '@/lib/auth';
import { profileLine, profileRows, splitName } from '@/lib/profile';
import { setLearnSpace, useLearnSpaces } from '@/lib/learnSpace';
import { CLASSROOM_INFO, PERFORMANCE } from '@/lib/demo';
import { kindLabel } from '@/lib/courseBuilder';
import { CourseCard, joinLiveCourse } from './learn';
import { useMyAttendancePercent } from './attendance';
import { MeetingBanner } from '@/components/MeetingBanner';
import type { Course, CourseDetail, CourseLessonRow, LeaveSummary, LearnDetail, LearnSpace } from '@/lib/types';
import { colors, fonts } from '@/theme/tokens';

const pad = (n: number) => String(n).padStart(2, '0');

/** GET /courses/continue: the next lesson after the last one the student completed. */
type ContinueInfo = {
  course: Course; lesson: { id: number; title: string; number: number; duration?: string | null } | null;
  item: { id: number; title: string; kind: any } | null; done: number; total: number; lessons: number; finished: boolean;
  /** Live-only course: its next class instead of a lesson. */
  live?: { starts_at: string; ends_at: string; title?: string | null; state: 'live' | 'upcoming' } | null; attended?: number;
} | null;
const LESSON_TINTS = [['#F4F1FF', '#C9BEF5'], ['#EEF8FC', '#B4D7E6'], ['#EEFAF1', '#B5E2BE'], ['#FDF1F8', '#EDBEDD'], ['#FFF8E5', '#EBD596']] as const;

/** The student's class subjects and the one picked in Classroom (remembered with the learning space). */
function useSubjects() {
  const learn = useLearnSpaces();
  const subjects = learn.spaces.filter((s) => s.type === 'subject');
  const selected = learn.selected?.type === 'subject' ? learn.selected : subjects.find((s) => s.title === 'Fiqh') ?? subjects[0] ?? null;
  return { subjects, selected, select: (s: LearnSpace) => setLearnSpace(s.key), loading: learn.loading };
}

/** The six classroom tiles; they open the picked subject's content. */
function ClassTiles({ space, lesson }: { space: LearnSpace | null; lesson?: number }) {
  const base = useBase();
  const learn = (section: string) => () => router.push((space ? `${base}/learn/${section}?space=${space.key}` : `${base}/learn/${section}`) as any);
  // Text book, Work book and Class note open just that PDF.
  const pdf = (type: 'textbook' | 'workbook' | 'note') => () =>
    router.push(`${base}/pdf?type=${type}${space ? `&space=${space.key}` : ''}${lesson && type === 'note' ? `&lesson=${lesson}` : ''}` as any);
  return (
    <TileRows cols={3} gap={10}>
      <AppTile label="Text book" icon="book" g={G.indigo} tint="#EEF1FF" onPress={pdf('textbook')} />
      <AppTile label="Work book" icon="pencil" g={G.orange} tint="#FFF6E2" tag={{ text: 'DUE', bg: '#FBD9DC', ink: colors.red }} onPress={pdf('workbook')} />
      <AppTile label="Class note" icon="document-text" g={G.pink} tint="#FDF0F7" onPress={pdf('note')} />
      <AppTile label="Puzzle" icon="extension-puzzle" g={G.green} tint="#ECF9F2" onPress={() => router.push(`${base}/games` as any)} />
      <AppTile label="Test" icon="checkmark-circle" g={G.purple} tint="#F5EEFE" tag={{ text: 'NEW', bg: colors.mint[0], ink: colors.mint[1] }} onPress={learn('exam')} />
      <AppTile label="Report" icon="bar-chart" g={G.blue} tint="#EDF4FF" onPress={() => router.push(`${base}/performance` as any)} />
    </TileRows>
  );
}

/** Lessons of the picked subject with Upcoming / Done tabs. */
function LessonsBlock({ subjects, selected, onSelect, detail, doneFirst, course, onPickCourse }: {
  subjects: LearnSpace[]; selected: LearnSpace | null; onSelect: (s: LearnSpace) => void; detail?: LearnDetail; doneFirst?: boolean;
  course?: Course; onPickCourse?: () => void;
}) {
  const base = useBase();
  const [tab, setTab] = useState<'up' | 'done'>(doneFirst ? 'done' : 'up');
  const name = selected?.title ?? 'Fiqh';
  const all = detail?.syllabus ?? [];
  const up = all.filter((l) => !l.done);
  const done = all.filter((l) => l.done).reverse();
  const list = tab === 'up' ? up : done;
  const tabs = [{ key: 'up' as const, label: `Upcoming · ${up.length}` }, { key: 'done' as const, label: `Done · ${done.length}` }];
  return (
    <View style={{ marginTop: 18 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h2">Lessons</T>
        {subjects.length ? (
          <Select compact label={undefined} value={selected?.key ?? ''} options={[...(course ? [{ key: 'my-course', label: course.title }] : []), ...subjects.map((s) => ({ key: s.key, label: s.title }))]}
            onChange={(k) => { if (k === 'my-course') return onPickCourse?.(); const s = subjects.find((x) => x.key === k); if (s) onSelect(s); }} />
        ) : null}
      </Row>
      <Tabs value={tab} onChange={setTab} options={doneFirst ? [tabs[1], tabs[0]] : tabs} />
      <View style={{ gap: 8 }}>
        {list.map((l, i) => {
          const t = LESSON_TINTS[i % 5];
          const current = tab === 'up' && i === 0;
          const href = tab === 'done' ? `${base}/class-done?space=${selected?.key ?? ''}&pos=${l.position}` : current ? `${base}/live` : null;
          return (
            <Pressable key={l.position} accessibilityRole="button" accessibilityLabel={`${name} lesson ${l.position}: ${l.title}`}
              onPress={() => (href ? router.push(href as any) : demoNote('This lesson opens on its class day.'))}
              style={{ minHeight: 58, borderRadius: 18, backgroundColor: t[0], borderWidth: 1.5, borderColor: t[1], flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 12 }}>
              <T v="small" numberOfLines={1} style={{ width: 108, fontSize: 11 }}>{name} · lesson {pad(l.position)}</T>
              <T v="h3" style={{ flex: 1 }} numberOfLines={1}>{l.title}</T>
              <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === 'done' ? colors.mint[0] : current ? '#FBD9DC' : colors.butter[0] }}>
                {tab === 'done' ? <Ionicons name="checkmark" size={14} color={colors.mint[1]} />
                  : <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: current ? '#D6336C' : 'transparent', borderWidth: current ? 0 : 1.5, borderColor: colors.butter[1] }} />}
              </View>
            </Pressable>
          );
        })}
        {!list.length ? <T v="small" style={{ padding: 16, textAlign: 'center' }}>{tab === 'up' ? 'All lessons done. MashaAllah!' : 'No lessons done yet.'}</T> : null}
      </View>
    </View>
  );
}

/** Subject tiles of the course (or only the extra tiles when there is no course to show). */
function SubjectTilesOrEmpty({ c, extra }: { c: CourseDetail | null; extra: React.ReactNode[] }) {
  if (c) return <SubjectTiles c={c} extra={extra} />;
  return <Grid cols={{ phone: 2, tablet: 3, desktop: 4 }} gap={12}>{extra}</Grid>;
}

/** Resource lessons that are not in a subject: for the whole class. */
function ClassResources({ c }: { c: CourseDetail }) {
  const ls = (c.lessons ?? []).filter((l) => l.resources && (!l.subject_id || !c.subjects?.some((x) => x.id === l.subject_id)));
  if (!ls.some((l) => l.items.length)) return null;
  return <View style={{ gap: 8, marginTop: 4 }}><T style={{ fontFamily: fonts.semibold, fontSize: 15 }}>For the whole class</T><ResourceTiles c={c} lessons={ls} /></View>;
}

/* ---------- My Classroom ---------- */
export function ClassroomScreen() {
  const base = useBase();
  const { user } = useAuth();
  // "Zahra's Classroom · Class 5 · Noon Buds": the signed-in learner's own name, class and institution.
  const roomLine = [`${splitName(user?.name).first}'s Classroom`, user?.class_label ? `Class ${user.class_label}` : null, user?.tenant_name].filter(Boolean).join(' · ');
  const { subjects, selected, select } = useSubjects();
  const detail = useApi<LearnDetail>(selected ? `/learn/subject/${selected.id}` : null);
  // The card shows a course the student bought: its next lesson, teacher and live time.
  const mine = useApi<Course[]>('/courses?scope=mine');
  const [courseId, setCourseId] = useState<number | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  // Up next: where the student stopped (last course worked on, or the one picked with the switcher).
  const cont = useApi<ContinueInfo>(courseId ? `/courses/continue?course=${courseId}` : '/courses/continue');
  // No course yet: the server sends an empty answer, so only trust it when it names a course.
  const contData = cont.data?.course ? cont.data : null;
  // A finished course does not take the big card: show an unfinished one when there is one.
  const unfinished = contData?.finished && courseId === null ? mine.data?.find((c) => c.id !== contData.course.id && (c.progress ?? 0) < 100) : undefined;
  const course = unfinished ?? mine.data?.find((c) => c.id === (courseId ?? contData?.course.id)) ?? mine.data?.[0];
  const next = contData && contData.course.id === course?.id ? contData : null;
  const noCourse = !mine.loading && !mine.error && !mine.data?.length;
  const courseDetail = useApi<LearnDetail>(course && !next ? `/learn/course/${course.id}` : null);
  const cdet = useApi<CourseDetail>(course && course.format !== 'live' ? `/courses/${course.id}` : null);
  const current = course ? courseDetail.data?.syllabus.find((l) => !l.done) : detail.data?.syllabus.find((l) => !l.done);
  const name = course ? course.title : selected?.title ?? CLASSROOM_INFO.live.subject;
  const teacher = course?.teacher_name ?? '';
  const liveWhen = course ? (course.next_live_at ? `LIVE ${course.next_live_at.toUpperCase()}` : null) : CLASSROOM_INFO.live.when;
  // Course items are named "Lesson 6 · Letters with harakath": split into the number and the name.
  const m = current?.title.match(/^lesson\s*(\d+)\s*[·:-]\s*(.+)$/i);
  const lessonNo = m ? Number(m[1]) : current?.position ?? 1;
  const lessonTitle = m ? m[2] : current?.title ?? (course ? 'Lessons coming soon' : 'Najas');
  const liveCourse = course?.format === 'live';
  const liveNext = next?.live ?? null;
  const lessonLine = liveCourse ? `${course!.title} · live class` : next?.lesson ? `${course!.title} · Lesson ${pad(next.lesson.number)} of ${pad(next.lessons)}`
    : course ? `${course.category} · Lesson ${pad(lessonNo)}` : `${name} · Lesson ${pad(current?.position ?? 5)}`;
  const heroTitle = liveCourse ? (liveNext ? new Date(liveNext.starts_at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'No class planned') : next ? (next.finished ? 'Course complete!' : next.lesson?.title ?? 'Lessons coming soon') : lessonTitle;
  const play = () => {
    if (!course) return router.push(`${base}/live` as any);
    if (liveCourse) return liveNext?.state === 'live' ? joinLiveCourse(course.id) : router.push(`${base}/courses/${course.id}` as any);
    if (next?.finished) return router.push(`${base}/courses/${course.id}` as any);
    if (next?.lesson) return router.push(`${base}/courses/${course.id}/play?lesson=${next.lesson.id}${next.item ? `&item=${next.item.id}` : ''}` as any);
    router.push(`${base}/courses/${course.id}` as any);
  };

  return (
    <Screen bar={false}>
      <BrandRow base={base} title="Classroom" />

      {/* The learner: avatar, name, class and madrasa. */}
      <Row gap={14} style={{ marginTop: 6 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.mint[0], alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ fontFamily: fonts.fun, fontSize: 28, color: colors.mint[1] }}>{(user?.name ?? 'A')[0]}</T>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 26, color: colors.ink }}>{splitName(user?.name).first || 'My classroom'}</T>
          <T numberOfLines={1} style={{ color: colors.muted }}>{[user?.class_label ? `Class ${user.class_label}` : null, user?.tenant_name].filter(Boolean).join(' | ') || roomLine}</T>
        </View>
      </Row>

      <MeetingBanner />
      {noCourse ? <ChooseCourse /> : null}
      {/* Live now: Join. Otherwise what is left to watch: Continue. */}
      {noCourse || !course ? null : liveCourse && liveNext?.state === 'live' ? (
        <View style={{ marginTop: 14 }}><LiveBar label="Live Now" onPress={play} /></View>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel={next?.finished ? 'Review the course' : 'Continue learning'} onPress={play}
          style={{ marginTop: 14, borderRadius: 24, overflow: 'hidden' }}>
          <LinearGradient colors={['#5B43E0', '#9B7BE8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingVertical: 12, paddingLeft: 12, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${course.title}. Change course`} onPress={() => (mine.data?.length ? setPickOpen(true) : router.push(`${base}/courses` as any))}
              style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <CourseLogo title={course.title} logo={course.logo_url} category={course.category} size={50} />
              {(mine.data?.length ?? 0) > 1 ? <View style={{ position: 'absolute', right: 2, bottom: 2, width: 18, height: 18, borderRadius: 9, backgroundColor: '#EEF3F5', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="swap-horizontal" size={11} color={colors.ink} /></View> : null}
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T numberOfLines={1} style={{ color: '#EDE7FF', fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.5 }}>{liveCourse ? (liveNext ? 'NEXT LIVE CLASS' : course.title.toUpperCase()) : next?.finished ? 'ALL LESSONS DONE' : next?.done ? 'CONTINUE' : 'START HERE'} · {lessonLine}</T>
              <T numberOfLines={1} style={{ color: '#FFF', fontFamily: fonts.semibold, fontSize: 18 }}>{heroTitle}</T>
              {!liveCourse && next && next.total ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, maxWidth: 260 }}>
                  <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' }}><View style={{ width: `${Math.round((next.done / next.total) * 100)}%`, height: 5, backgroundColor: '#FFF' }} /></View>
                  <T style={{ color: '#FFF', fontSize: 11, fontFamily: fonts.semibold }}>{next.done}/{next.total}</T>
                </View>
              ) : null}
            </View>
            <View style={{ height: 44, borderRadius: 22, backgroundColor: '#FFF', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name={liveCourse ? 'calendar' : next?.finished ? 'refresh' : 'play'} size={16} color="#5B36C9" />
              <T style={{ fontFamily: fonts.semibold, color: '#46308A' }}>{liveCourse ? 'Timetable' : next?.finished ? 'Review' : next?.done ? 'Continue' : 'Start'}</T>
            </View>
          </LinearGradient>
        </Pressable>
      )}

      {/* Subjects of the class, then Activities · Study Tools · Games · Report. */}
      {noCourse && !subjects.length ? null : (
        <View style={{ marginTop: 20, gap: 12 }}>
          {course && !cdet.data && cdet.loading ? <Loading /> : (
            <>
              {course && !liveCourse && cdet.data ? (
                <>
                  <T style={{ fontFamily: fonts.semibold, fontSize: 18, letterSpacing: 1.5, textAlign: 'center', color: colors.ink }}>SUBJECTS</T>
                  <SubjectTilesOrEmpty c={cdet.data} extra={[]} />
                  <View style={{ height: 2, borderRadius: 1, backgroundColor: 'rgba(16,48,58,0.12)', marginVertical: 4, marginHorizontal: 4 }} />
                </>
              ) : null}
              {/* Activities, study tools, games (each chosen per class by the office) and the report. */}
              <Grid cols={{ phone: 2, tablet: 4, desktop: 4 }} gap={12}>
                {[
                  <AppTile key="act" label="Activities" icon="color-palette" g={G.pink} tint={pale(G.pink)} height={120} onPress={() => router.push(`${base}/activities` as any)} />,
                  <AppTile key="tools" label="Study Tools" icon="book" g={G.orange} tint={pale(G.orange)} height={120} onPress={() => router.push(`${base}/tools/chart` as any)} />,
                  <AppTile key="games" label="Games" icon="game-controller" g={G.green} tint={pale(G.green)} height={120} onPress={() => router.push(`${base}/games` as any)} />,
                  <AppTile key="report" label="Report" icon="bar-chart" g={G.blue} tint={pale(G.blue)} height={120} onPress={() => router.push(`${base}/performance` as any)} />,
                ]}
              </Grid>
              {/* Class-wide games, questions and exams (resource lessons outside any subject). */}
              {cdet.data && !liveCourse ? <ClassResources c={cdet.data} /> : null}
            </>
          )}
        </View>
      )}

      <Modal visible={pickOpen} transparent animationType="fade" onRequestClose={() => setPickOpen(false)}>
        <Pressable accessibilityLabel="Close" onPress={() => setPickOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(11,42,53,0.42)', justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: colors.bg, borderRadius: 26, padding: 14, gap: 8, width: '100%', maxWidth: 440, alignSelf: 'center' }}>
            <T v="h3" style={{ marginBottom: 4 }}>My courses</T>
            {(mine.data ?? []).map((c) => (
              <Pressable key={c.id} accessibilityRole="button" onPress={() => { setCourseId(c.id); setPickOpen(false); }}
                style={{ backgroundColor: '#FFF', borderRadius: 18, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: c.id === course?.id ? colors.violet : 'transparent' }}>
                <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: '#FFF', borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}><CourseLogo title={c.title} logo={c.logo_url} size={46} /></View>
                <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold }}>{c.title}</T><T v="small">{c.teacher_name ?? c.category}{c.progress != null ? ` · ${c.progress}% done` : ''}</T></View>
                {c.id === course?.id ? <Ionicons name="checkmark-circle" size={22} color={colors.violet} /> : null}
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" onPress={() => { setPickOpen(false); router.push(`${base}/courses` as any); }} style={{ padding: 10, alignItems: 'center' }}>
              <T style={{ color: colors.violet, fontFamily: fonts.semibold }}>+ Get a new course</T>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

    </Screen>
  );
}

/** A student without a course: every course, to pick one and start. */
function ChooseCourse() {
  const list = useApi<Course[]>('/courses');
  const courses = (list.data ?? []).filter((c) => !c.enrolled);
  return (
    <View style={{ marginTop: 10, gap: 10 }}>
      <LinearGradient colors={['#5B43E0', '#9B7BE8', '#D59BE0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 30, padding: 20, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -60, top: -40, width: 230, height: 230, borderRadius: 115, backgroundColor: 'rgba(255,255,255,0.12)' }} />
        <T style={{ color: '#EDE7FF', fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.5 }}>START LEARNING</T>
        <T style={{ color: '#FFF', fontFamily: fonts.fun, fontSize: 28, lineHeight: 36, marginTop: 4 }}>Choose your course</T>
        <T style={{ color: '#EDE7FF', marginTop: 4 }}>Pick one below to join. Your next lesson will show here every time you open the app.</T>
      </LinearGradient>
      {list.loading && !list.data ? <T v="small">Loading courses…</T> : (
        <Grid cols={{ phone: 1, tablet: 2, desktop: 3 }} gap={12}>
          {courses.map((c) => <CourseCard key={c.id} c={c} />)}
        </Grid>
      )}
    </View>
  );
}

/* ---------- Class done (a finished lesson) ---------- */
export function ClassDoneScreen() {
  const { space, pos } = useLocalSearchParams<{ space?: string; pos?: string }>();
  const { subjects, selected, select } = useSubjects();
  const subject = subjects.find((s) => s.key === space) ?? selected;
  const { user } = useAuth();
  const detail = useApi<LearnDetail>(subject ? `/learn/subject/${subject.id}` : null);
  const lesson = detail.data?.syllabus.find((l) => String(l.position) === pos) ?? detail.data?.syllabus.filter((l) => l.done).pop();
  const video = detail.data?.materials.find((m) => m.kind === 'video' && lesson && m.title.startsWith(`Lesson ${lesson.position} `));

  return (
    <Screen>
      <Row style={{ marginBottom: 10 }}>
        <View style={{ backgroundColor: colors.mint[0], borderRadius: 14, paddingHorizontal: 12, height: 28, justifyContent: 'center' }}>
          <T style={{ color: colors.mint[1], fontFamily: fonts.semibold, fontSize: 12 }}>✓ Class done</T>
        </View>
      </Row>
      <T style={{ color: colors.violet, fontFamily: fonts.semibold }}>{subject?.title ?? 'Fiqh'} · Lesson {pad(lesson?.position ?? 4)}</T>
      <T v="h1">{lesson?.title ?? 'Thahur'}</T>
      <T v="small">{[subject?.subtitle, user?.tenant_name].filter(Boolean).join(' · ')}</T>

      <View style={{ marginTop: 14 }}><ClassTiles space={subject} lesson={lesson?.position} /></View>

      <LinearGradient colors={['#0B5166', '#5B43E0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ marginTop: 14, borderRadius: 26, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 70, height: 52, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.arabic, fontSize: 22, color: '#FFF' }}>فقه</T></View>
        <View style={{ flex: 1, gap: 4 }}>
          <T style={{ color: '#FFF', fontFamily: fonts.semibold }}>Recorded class</T>
          <T style={{ color: '#D9F2F5', fontSize: 11 }}>38 min · watched 30%</T>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' }}><View style={{ width: '30%', height: 4, borderRadius: 2, backgroundColor: colors.yellow }} /></View>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Play recorded class" onPress={() => (video?.url && video.url !== '#' ? Linking.openURL(video.url) : demoNote('Demo: the recording plays here once it is uploaded.'))}
          style={{ backgroundColor: '#FFF', borderRadius: 18, height: 36, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="play" size={12} color={colors.ink} /><T style={{ fontFamily: fonts.semibold, fontSize: 13 }}>Play now</T>
        </Pressable>
      </LinearGradient>

      <LessonsBlock subjects={subjects} selected={subject} onSelect={select} detail={detail.data} doneFirst />
    </Screen>
  );
}

/* ---------- Explore (tab) ---------- */
export function ExploreScreen() {
  const base = useBase();
  const go = (p: string) => () => router.push(`${base}${p}` as any);
  const customTypes = useApi<{ type: string; label: string }[]>("/study-tools/types");
  return (
    <Screen bar={false}>
      <T v="h1" style={{ marginTop: 8 }}>Explore</T>
      <T v="small">Play, listen and learn</T>
      <MeetingBanner />

      <BigCard g={['#FF9A3D', '#FF5E7E']} tag="NOON GAMES" title="Games" cta="Play" icon="game-controller-outline" onPress={go('/games')} />
      <BigCard g={['#5B43E0', '#9B7BE8']} tag="STORIES · SEERAH · DUAS" title="Audiobook" cta="Listen" icon="headset-outline" onPress={go('/audio')} />
      <BarCard g={['#0E7A50', '#22A86B']} icon="book-outline" title="Quran & Hifz" sub="Read, listen and memorise" onPress={go('/quran')} />
      <BarCard g={['#0F766E', '#14B8A6']} icon="people-circle-outline" title="Meetings" sub="Join your madrasa's meetings with teachers" onPress={go('/meetings')} />

      <View style={{ marginTop: 12 }}>
        <TileRows cols={3} gap={10}>
          <IconTile gradient={['#B05CF0', '#7B2FD8']} icon="sparkles" label="Stories" onPress={go('/audio')} />
          <IconTile gradient={['#4C8DF6', '#1F5FE0']} icon="bulb" label="Quiz" onPress={go('/games')} />
        </TileRows>
      </View>

      <T v="h2" style={{ marginTop: 18, marginBottom: 10 }}>Study tools</T>
      <TileRows cols={4} gap={8}>
        <IconTile gradient={['#3DD9A8', '#0E7A50']} icon="flower-outline" label="Adkar" onPress={go('/tools/adkar')} />
        <IconTile gradient={['#FFD25A', '#F08A24']} icon="stats-chart" label="Charts" onPress={go('/tools/chart')} />
        <IconTile gradient={['#B05CF0', '#7B2FD8']} icon="color-palette-outline" label="Activities" onPress={go('/activities')} />
        {(customTypes.data ?? []).map((c) => <IconTile key={c.type} gradient={['#7D9BFF', '#4255E0']} icon="apps-outline" label={c.label} onPress={go(`/tools/${c.type}`)} />)}
        <IconTile gradient={['#FFB547', '#E07B0E']} icon="storefront-outline" label="Shop" onPress={go('/shop')} />
      </TileRows>
    </Screen>
  );
}

function BigCard({ g, tag, title, cta, icon, onPress }: { g: readonly string[]; tag: string; title: string; cta: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={{ marginTop: 12 }}>
      <LinearGradient colors={g as unknown as [string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 130, borderRadius: 28, padding: 18, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -30, top: -40, width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.14)' }} />
        <Ionicons name={icon} size={64} color="#FFF" style={{ position: 'absolute', right: 22, top: 32 }} />
        <T style={{ color: 'rgba(255,255,255,0.9)', fontFamily: fonts.semibold, fontSize: 11 }}>{tag}</T>
        <T style={{ color: '#FFF', fontFamily: fonts.fun, fontSize: 28 }}>{title}</T>
        <View style={{ marginTop: 'auto', alignSelf: 'flex-start', backgroundColor: '#FFF', borderRadius: 16, height: 32, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="play" size={11} color={g[1]} /><T style={{ color: g[1], fontFamily: fonts.semibold, fontSize: 13 }}>{cta}</T>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

function BarCard({ g, icon, title, sub, onPress }: { g: readonly string[]; icon: keyof typeof Ionicons.glyphMap; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={{ marginTop: 12 }}>
      <LinearGradient colors={g as unknown as [string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ minHeight: 64, borderRadius: 22, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Ionicons name={icon} size={26} color="#FFF" />
        <View style={{ flex: 1 }}>
          <T style={{ color: '#FFF', fontFamily: fonts.fun, fontSize: 17 }}>{title}</T>
          <T style={{ color: 'rgba(255,255,255,0.88)', fontSize: 11 }}>{sub}</T>
        </View>
        <View style={{ backgroundColor: '#FFF', borderRadius: 15, height: 30, paddingHorizontal: 12, justifyContent: 'center' }}><T style={{ color: g[1], fontFamily: fonts.semibold, fontSize: 13 }}>Open</T></View>
      </LinearGradient>
    </Pressable>
  );
}

/* ---------- Profile hub (tab) ---------- */
export function ProfileHubScreen() {
  const base = useBase();
  const { user, logout, refresh } = useAuth();
  const leave = useApi<LeaveSummary>('/leave-requests');
  const fullName = user?.name ?? 'Student';
  const attPct = useMyAttendancePercent();
  const myFees = useApi<{ due_total: number; fees: { status: string }[] }>('/fees').data;
  const due = myFees?.due_total ?? 0;
  const dueCount = myFees?.fees.filter((f) => f.status === 'due').length ?? 0;
  const go = (p: string) => () => router.push(`${base}${p}` as any);
  return (
    <Screen bar={false}>
      <HeroHeader g={['#0B5166', '#5B43E0']} logo initials={fullName[0]} photo={user?.photo_url} onPhoto={() => changeMyPhoto(!!user?.photo_url, refresh)} name={fullName} sub={profileLine(user)} pill={`★ ${PERFORMANCE.stats.stars} stars · Level 6`}
        right={(
          <Row gap={8}>
            {user?.role === 'parent' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Switch child" onPress={() => demoNote('Demo: parents with more than one child switch between them here.')}
                style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <T style={{ color: '#FFF', fontFamily: fonts.medium, fontSize: 13 }}>Switch</T><Ionicons name="chevron-down" size={14} color="#FFF" />
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Log out"
              onPress={async () => { if (await confirmBox('Log out of Noon Learn on this device?', { yes: 'Log out', danger: true })) { await logout(); router.replace('/login' as any); } }}
              style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="log-out-outline" size={16} color="#FFF" /><T style={{ color: '#FFF', fontFamily: fonts.medium, fontSize: 13 }}>Log out</T>
            </Pressable>
          </Row>
        )}
        stats={[[attPct, 'Attendance'], [PERFORMANCE.stats.avg, 'Avg score'], [`₹${due.toLocaleString('en-IN')}`, 'Fees due']]} />
      <OverlapCard>
        <TileRows cols={3} gap={10}>
          <AppTile label="Bio" icon="id-card" g={G.pink} tint="#FDF1F8" onPress={go('/bio')} />
          <AppTile label="Performance" icon="trending-up" g={G.blue} tint="#EDF4FF" onPress={go('/performance')} />
          <AppTile label="Attendance" icon="calendar" g={G.green} tint="#ECF9F2" onPress={go('/attendance')} />
          <AppTile label="Fees" icon="cash" g={G.orange} tint="#FFF6E2" badge={dueCount || undefined} onPress={go('/fees')} />
          <AppTile label="Settings" icon="settings" g={G.gray} tint="#F1F4F5" onPress={go('/settings')} />
          <AppTile label="Help" icon="chatbubble-ellipses" g={G.purple} tint="#F5EEFE" onPress={go('/help')} />
        </TileRows>
      </OverlapCard>
      <Card onPress={go('/leave')} style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Ionicons name="airplane-outline" size={22} color={colors.ink} />
        <T v="h3" style={{ flex: 1 }}>Leave request</T>
        <T v="small">{leave.data ? `${leave.data.remaining} days left ›` : '›'}</T>
      </Card>
    </Screen>
  );
}

/* ---------- Bio ---------- */
export function BioScreen() {
  const { user } = useAuth();
  return (
    <Screen bar={false}>
      <View style={{ position: 'absolute', left: -40, right: -40, top: -12, height: 230, backgroundColor: colors.pink[0], borderBottomLeftRadius: 60, borderBottomRightRadius: 60 }} />
      <Row style={{ justifyContent: 'space-between', height: 56 }}>
        <IconButton name="chevron-back" label="Back" size={52} onPress={() => (router.canGoBack() ? router.back() : router.replace('/student/profile' as any))} />
        <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={() => demoNote('To change these details, please ask your institution office.')}
          style={{ height: 46, paddingHorizontal: 18, borderRadius: 23, backgroundColor: '#FFF', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="pencil" size={15} color={colors.ink} /><T style={{ fontFamily: fonts.medium }}>Edit</T>
        </Pressable>
      </Row>
      <Row gap={14} style={{ marginTop: 10 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#FFF', borderWidth: 4, borderColor: '#EAB9DF', alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ fontSize: 34, fontFamily: fonts.semibold, color: '#74266A' }}>{splitName(user?.name).first[0]}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 24, color: '#3A1233' }}>{splitName(user?.name).first}</T>
          {splitName(user?.name).last ? <T style={{ fontSize: 26, fontFamily: fonts.semibold, color: '#3A1233' }}>{splitName(user?.name).last}</T> : null}
          <T style={{ fontSize: 13, color: '#74266A' }}>{profileLine(user)}</T>
        </View>
      </Row>
      <T v="h2" style={{ marginTop: 26, marginBottom: 10 }}>Bio</T>
      <DetailRows rows={profileRows(user)} />
    </Screen>
  );
}

/* ---------- Performance ---------- */
export function PerformanceScreen() {
  const base = useBase();
  const p = PERFORMANCE;
  const gradeTint: Record<string, readonly [string, string]> = { 'A+': colors.mint, A: colors.sky, 'B+': colors.butter };
  return (
    <Screen>
      <T v="h1">Performance</T>
      <T v="small">{profileLine(useAuth().user)}</T>
      <Row gap={8} style={{ marginTop: 12 }}>
        <MiniStat value={p.stats.attendance} label="Attendance" tint={colors.mint} />
        <MiniStat value={`${p.stats.stars} ★`} label="Stars" tint={colors.butter} />
        <MiniStat value={p.stats.avg} label="Avg score" tint={colors.lav} />
      </Row>
      <Panel title="By subject" right={<T v="small">{p.term}</T>}>
        {p.subjects.map(([name, v, c]) => (
          <Row key={name} gap={10}>
            <T style={{ width: 76, fontSize: 13 }}>{name}</T>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: '#E3ECEF' }}><View style={{ width: `${v}%`, height: 8, borderRadius: 4, backgroundColor: c }} /></View>
            <T style={{ width: 40, textAlign: 'right', fontFamily: fonts.semibold, fontSize: 13 }}>{v}%</T>
          </Row>
        ))}
      </Panel>
      <View style={{ marginTop: 12 }}><WorkbookResults url="/me/workbooks" title="Workbooks" /></View>
      <Panel title="Exam results">
        {p.exams.map(([g, title, sub, score]) => (
          <Row key={title} gap={12}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: (gradeTint[g] ?? colors.sky)[0], alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontFamily: fonts.semibold, color: (gradeTint[g] ?? colors.sky)[1] }}>{g}</T>
            </View>
            <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold }}>{title}</T><T v="small">{sub}</T></View>
            <T style={{ fontFamily: fonts.semibold }}>{score}</T>
          </Row>
        ))}
      </Panel>
      <Button title="Previous exam results" icon="document-text-outline" kind="ghost" style={{ marginTop: 12 }} onPress={() => router.push(`${base}/learn/result` as any)} />
      <Button title="Salah assessment report" icon="business-outline" kind="ghost" style={{ marginTop: 10 }} onPress={() => router.push(`${base}/salah-report` as any)} />
    </Screen>
  );
}
