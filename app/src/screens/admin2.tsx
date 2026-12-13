// Institute admin screens from the second design round, plus the course editor shared
// with super admin and the public admission form.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { confirmBox } from '@/lib/dialog';
import { Image, Linking, Platform, Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Card, IconButton, Row, Screen, T } from '@/components/ui';
import { demoNote, Tag } from '@/components/kit';
import { BottomActions, ChoiceChips, DateInput, Input, MiniStat, Panel, Select, Status, Stepper, Swatches, TileRows, ToggleChips } from '@/components/kit2';
import { Logo } from '@/components/Logo';
import { CourseLogo } from '@/components/CourseLogo';
import * as DocumentPicker from 'expo-document-picker';
import { RoleProfileScreen, RoleSettingsScreen, T_ } from './roles2';
import { Application, AppStatus, refreshApplications, setStatus, submitApplication, useApplications } from '@/lib/admissions';
import { CredentialsCard, type Credential } from './admissionsPortal';
import { requestApproval, uploadLogo } from '@/lib/approvals';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { profileRows } from '@/lib/profile';
import { useAuth } from '@/lib/auth';
import type { BCourse } from '@/lib/courseBuilder';
import type { Board, SchoolClass } from '@/lib/types';
import { CategoryField, CourseStructure, LiveTimetable } from './courseBuilder';
import { colors, fonts } from '@/theme/tokens';
import { ImageHint } from '@/components/ImageHint';

const TINTS = [colors.lav, colors.sky, colors.mint, colors.pink, colors.butter];
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const back = (to: string) => () => (router.canGoBack() ? router.back() : router.replace(to as any));
const SEATS = 60;

/* ---------- Admissions ---------- */
export function AdmissionsScreen() {
  const apps = useApplications();
  const [tab, setTab] = useState<AppStatus>('new');
  const count = (s: AppStatus) => apps.filter((a) => a.status === s).length;
  const link = 'noonlearn.app/apply/NOON01';
  const copy = async () => {
    try { await (globalThis as any).navigator?.clipboard?.writeText(`https://${link}`); demoNote('Link copied.'); } catch { demoNote(`Copy this link: https://${link}`); }
  };
  const share = () => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`Assalamu alaikum! Apply for Noon Class 2026–27 here: https://${link}`)}`);
  const list = apps.filter((a) => a.status === tab);
  return (
    <Screen>
      <T v="h1">Admissions</T>
      <T v="small">Academic year 2026–27 · open</T>
      <Row gap={8} style={{ marginTop: 12 }}>
        <MiniStat value={count('new')} label="New" tint={colors.butter} />
        <MiniStat value={count('review')} label="In review" tint={colors.sky} />
        <MiniStat value={36 + count('admitted')} label="Admitted" tint={colors.mint} />
        <MiniStat value={Math.max(0, SEATS - 36 - count('admitted'))} label="Seats left" tint={colors.lav} />
      </Row>
      <LinearGradient colors={['#14945A', '#22C17A']} style={{ marginTop: 12, borderRadius: 26, padding: 16, gap: 10 }}>
        <Row gap={10}>
          <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="logo-whatsapp" size={22} color="#FFF" /></View>
          <View style={{ flex: 1 }}><T style={{ color: '#FFF', fontFamily: fonts.semibold, fontSize: 16 }}>Share admission form</T><T style={{ color: '#D7F5E6', fontSize: 12 }}>Parents fill it on their phone · no app needed</T></View>
        </Row>
        <Row style={{ backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 18, paddingLeft: 12, paddingRight: 4, height: 40 }}>
          <T style={{ color: '#FFF', flex: 1, fontSize: 13 }} numberOfLines={1}>{link}</T>
          <Pressable accessibilityRole="button" onPress={copy} style={{ backgroundColor: '#FFF', borderRadius: 16, height: 32, paddingHorizontal: 14, justifyContent: 'center' }}><T style={{ color: '#14945A', fontFamily: fonts.semibold, fontSize: 13 }}>Copy</T></Pressable>
        </Row>
        <Row gap={8}>
          <Pressable accessibilityRole="button" onPress={share} style={{ flex: 1, height: 44, borderRadius: 22, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' }}><T style={{ color: '#14945A', fontFamily: fonts.semibold }}>Send on WhatsApp</T></Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push('/apply/NOON01' as any)} style={{ height: 44, paddingHorizontal: 18, borderRadius: 22, borderWidth: 1.5, borderColor: '#FFF', alignItems: 'center', justifyContent: 'center' }}><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>Preview</T></Pressable>
        </Row>
      </LinearGradient>
      <View style={{ marginTop: 12 }}>
        <ChoiceChips value={tab} onChange={setTab} options={[{ key: 'new', label: `New · ${count('new')}` }, { key: 'review', label: `In review · ${count('review')}` }, { key: 'admitted', label: `Admitted · ${count('admitted')}` }, { key: 'rejected', label: `Rejected · ${count('rejected')}` }]} />
      </View>
      <View style={{ gap: 8, marginTop: 10 }}>
        {list.map((a, i) => (
          <Card key={a.id} onPress={() => router.push(`/admin/admissions/${a.id}` as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: TINTS[i % 5][0], alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold, color: TINTS[i % 5][1] }}>{initials(a.name)}</T></View>
            <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold }}>{a.name}</T><T v="small">Class {a.cls} · {a.board} · {a.when}</T></View>
            <Status text={{ new: 'New', review: 'In review', admitted: 'Admitted', rejected: 'Rejected' }[a.status]} />
          </Card>
        ))}
        {!list.length ? <T v="small" style={{ textAlign: 'center', padding: 20 }}>No applications here.</T> : null}
      </View>
    </Screen>
  );
}

export function AdmissionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = useApplications().find((x) => x.id === id);
  const [creds, setCreds] = useState<Credential[] | null>(null);
  const [admitting, setAdmitting] = useState(false);
  if (!a) return <Screen><T>Application not found.</T></Screen>;
  const admit = async () => {
    setAdmitting(true);
    try {
      const r = await api.post<{ credentials: Credential[] }>(`/admin/admissions/${encodeURIComponent(a.id)}/admit`, {});
      setCreds(r.credentials);
      await refreshApplications();
    } catch (e: any) { demoNote(e instanceof ApiError ? e.friendly : 'Could not admit.'); } finally { setAdmitting(false); }
  };
  const phone = a.phone.replace(/[^\d+]/g, '');
  const act = async (s: AppStatus, _note: string, msg: string) => {
    try { await setStatus(a.id, s); demoNote(msg); } catch (e: any) { demoNote(e instanceof ApiError ? e.friendly : e?.message ?? 'Could not update.'); }
  };
  return (
    <Screen overlay={a.status === 'admitted' || a.status === 'rejected' ? undefined : (
      <BottomActions>
        <Pressable accessibilityRole="button" onPress={() => act('rejected', 'Application rejected', `${a.name}'s application was rejected. The parent gets a message.`)} style={{ height: 54, paddingHorizontal: 22, borderRadius: 27, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: '#F3B7BD', justifyContent: 'center' }}><T style={{ color: colors.red, fontFamily: fonts.semibold }}>Reject</T></Pressable>
        <Pressable accessibilityRole="button" onPress={() => act('review', 'Interview booked', `Interview booked. ${a.parent} gets the time on WhatsApp.`)} style={{ height: 54, paddingHorizontal: 18, borderRadius: 27, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: colors.line, justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold }}>Interview</T></Pressable>
        <Pressable accessibilityRole="button" disabled={admitting} onPress={admit} style={{ flex: 1, height: 54, borderRadius: 27, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>{admitting ? 'Admitting…' : 'Admit ✓'}</T></Pressable>
      </BottomActions>
    )}>
      {creds ? <View style={{ marginBottom: 12 }}><CredentialsCard creds={creds} phone={a.phone} /></View> : null}
      <Row style={{ justifyContent: 'space-between' }}><T v="small">Application #{a.id}</T><Status text={{ new: 'New', review: 'In review', admitted: 'Admitted', rejected: 'Rejected' }[a.status]} /></Row>
      <Card style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 62, height: 62, borderRadius: 20, backgroundColor: colors.lav[0], alignItems: 'center', justifyContent: 'center' }}><T style={{ fontSize: 22, fontFamily: fonts.semibold, color: colors.lav[1] }}>{initials(a.name)}</T></View>
        <View style={{ flex: 1 }}><T v="h2">{a.name}</T><T v="small">{a.gender}{a.dob !== '—' ? ` · ${a.age} years · born ${a.dob}` : ''}</T><T style={{ color: colors.violet, fontFamily: fonts.semibold, fontSize: 13 }}>Applying for Class {a.cls} · {a.board} board</T></View>
      </Card>
      <Panel title="PARENT / GUARDIAN">
        {[['Name', a.parent], ['Relation', a.relation], ['Phone', a.phone], ['Lives in', a.city]].map(([k, v]) => <Row key={k} style={{ justifyContent: 'space-between' }}><T v="small">{k}</T><T style={{ fontFamily: fonts.medium }}>{v}</T></Row>)}
        <Row gap={10}>
          <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`https://wa.me/${phone.replace('+', '')}`)} style={{ flex: 1, height: 46, borderRadius: 23, backgroundColor: '#22C17A', alignItems: 'center', justifyContent: 'center' }}><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>WhatsApp</T></Pressable>
          <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${phone}`)} style={{ flex: 1, height: 46, borderRadius: 23, borderWidth: 1.5, borderColor: colors.violet, alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold }}>Call</T></Pressable>
        </Row>
      </Panel>
      <Panel title="STUDY DETAILS">
        {[['Board', a.board === 'AP' ? 'Sunni Vidyabhyasa Board (AP)' : a.board === 'EK' ? 'Sunni Board (EK)' : 'General'], ['Class', a.cls], ['Previous institution', a.prevMadrasa ?? '—'], ['Preferred time', a.time ?? '—']].map(([k, v]) => <Row key={k} style={{ justifyContent: 'space-between' }}><T v="small">{k}</T><T style={{ fontFamily: fonts.medium, flexShrink: 1, textAlign: 'right' }}>{v}</T></Row>)}
      </Panel>
      <Panel title="DOCUMENTS">
        {([['Birth certificate', a.docs.birth], ['Previous class TC', a.docs.tc], ['Student photo', a.docs.photo]] as const).map(([k, ok]) => (
          <Row key={k} gap={10}><Ionicons name="document-text-outline" size={20} color={colors.butter[1]} /><T style={{ flex: 1 }}>{k}</T><T style={{ fontFamily: fonts.semibold, fontSize: 12, color: ok ? colors.green : colors.red }}>{ok ? 'Uploaded' : 'Missing'}</T></Row>
        ))}
      </Panel>
      <Panel title="TIMELINE" style={{ marginBottom: 90 }}>
        {a.timeline.map(([t, w], i) => (
          <Row key={i} gap={10} style={{ alignItems: 'flex-start' }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, backgroundColor: i === 0 ? colors.green : colors.violet }} />
            <View><T style={{ fontFamily: fonts.medium }}>{t}</T><T v="small">{w}</T></View>
          </Row>
        ))}
      </Panel>
    </Screen>
  );
}

/** Public admission form (opened from the shared link, no login needed). */
export function AdmissionFormScreen() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const portal = useApi<{ institution: { name: string }; campaign: { title: string; year: string | null; closes_on: string | null; classes: string[] } | null }>(code ? `/portal/${encodeURIComponent(String(code))}` : null).data;
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<'Boy' | 'Girl'>('Boy');
  const [board, setBoard] = useState('AP board');
  const [cls, setCls] = useState('5');
  const [parent, setParent] = useState('');
  const [phone, setPhone] = useState('+971 ');
  const [docs, setDocs] = useState({ birth: false, tc: false, photo: false });
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (name.trim().length < 3 || parent.trim().length < 3 || phone.replace(/\D/g, '').length < 9) return demoNote('Please fill the student name, parent name and WhatsApp number.');
    setBusy(true);
    try {
      setDone(await submitApplication(String(code ?? 'NOON01'), { name: name.trim(), gender, dob, board: board.split(' ')[0], cls, parent: parent.trim(), phone: phone.trim(), docs }));
    } catch (e: any) { demoNote(e instanceof ApiError ? e.friendly : e?.message ?? 'Could not send the application.'); } finally { setBusy(false); }
  };
  if (done) {
    return (
      <Screen bar={false}>
        <View style={{ alignItems: 'center', marginTop: 60, gap: 12, padding: 20 }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: colors.mint[0], alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={48} color={colors.green} /></View>
          <T v="h1" style={{ textAlign: 'center' }}>Application sent</T>
          <T style={{ textAlign: 'center' }}>Your application number is <T style={{ fontFamily: fonts.semibold }}>{done}</T>. {portal?.institution.name ?? 'The office'} will message you on WhatsApp.</T>
        </View>
      </Screen>
    );
  }
  return (
    <Screen bar={false} overlay={<BottomActions><Pressable accessibilityRole="button" onPress={submit} style={{ flex: 1, height: 56, borderRadius: 28, backgroundColor: colors.yellow, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 5, borderBottomColor: colors.yellowDeep }}><T style={{ fontFamily: fonts.semibold, fontSize: 16, color: '#2A1E00' }}>{busy ? 'Sending…' : 'Submit application'}</T></Pressable></BottomActions>}>
      <LinearGradient colors={['#0B5166', '#5B43E0']} style={{ marginHorizontal: -20, marginTop: -12, padding: 20, paddingBottom: 46, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 }}>
        <View style={{ alignSelf: 'flex-start' }}><Logo stacked height={52} /></View>
        <T style={{ color: '#D9F2F5', marginTop: 16 }}>{[portal?.institution.name, portal?.campaign?.title ?? portal?.campaign?.year].filter(Boolean).join(' · ') || 'Admission'}</T>
        <Text style={{ fontFamily: fonts.fun, fontSize: 30, color: '#FFF' }}>Admission form</Text>
        <T style={{ color: '#D9F2F5', fontSize: 12 }}>Takes about 3 minutes{portal?.campaign?.closes_on ? ` · last date ${portal.campaign.closes_on}` : ''}</T>
      </LinearGradient>
      <Panel style={{ marginTop: -28 }}>
        <T style={{ color: colors.violet, fontFamily: fonts.semibold, fontSize: 12 }}>1 · STUDENT</T>
        <Input label="Student full name" value={name} onChangeText={setName} placeholder="eg. Rayan Ahmed" />
        <Row gap={10}><DateInput label="Date of birth" value={dob} onChange={setDob} max={new Date().toISOString().slice(0, 10)} /><Select label="Gender" value={gender} options={['Boy', 'Girl']} onChange={setGender} /></Row>
        <Row gap={10}><Select label="Board" value={board} options={['AP board', 'EK board', 'General']} onChange={setBoard} /><Select label="Class" value={cls} options={['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '+1', '+2']} onChange={setCls} /></Row>
      </Panel>
      <Panel>
        <T style={{ color: colors.violet, fontFamily: fonts.semibold, fontSize: 12 }}>2 · PARENT</T>
        <Input label="Parent name" value={parent} onChangeText={setParent} placeholder="Father / mother / guardian" />
        <Input label="WhatsApp number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      </Panel>
      <Panel style={{ marginBottom: 90 }}>
        <T style={{ color: colors.violet, fontFamily: fonts.semibold, fontSize: 12 }}>3 · DOCUMENTS</T>
        {([['birth', 'Birth certificate'], ['tc', 'Previous TC (if any)'], ['photo', 'Student photo']] as const).map(([k, l]) => (
          <Pressable key={k} accessibilityRole="button" onPress={() => setDocs({ ...docs, [k]: !docs[k] })}
            style={{ height: 52, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: docs[k] ? colors.green : colors.line, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 }}>
            <Ionicons name={k === 'photo' ? 'image-outline' : 'document-text-outline'} size={18} color={colors.ink} />
            <T style={{ flex: 1 }}>{l}</T>
            <T style={{ color: docs[k] ? colors.green : colors.violet, fontFamily: fonts.semibold, fontSize: 13 }}>{docs[k] ? 'Added ✓' : 'Upload'}</T>
          </Pressable>
        ))}
      </Panel>
    </Screen>
  );
}

/* ---------- Batches ---------- */
type Batch = { id: number; cls: string; name: string; board: string; course?: string | null; when: string; students: number; teachers: number; subjects: number; ct: string };
const BATCH_G: [string, string][] = [['#5B43E0', '#9B7BE8'], ['#0B5166', '#1F8AA8'], ['#14945A', '#4ED68A'], ['#FF9A3D', '#FF5E7E']];
// Batches come from GET /admin/batches; one shared copy so the Teachers page and Batches page agree.
let batches: Batch[] = [];
let batchesLoaded = false;
const bListeners = new Set<() => void>();
async function refreshBatches() {
  try { batches = await api.get<Batch[]>('/admin/batches'); batchesLoaded = true; bListeners.forEach((l) => l()); } catch { /* shown empty */ }
}
const useBatches = () => {
  React.useEffect(() => { if (!batchesLoaded) refreshBatches(); }, []);
  return useSyncExternalStore((l) => { bListeners.add(l); return () => { bListeners.delete(l); }; }, () => batches, () => batches);
};

export function BatchesScreen() {
  const list = useBatches();
  const total = list.reduce((n, b) => n + b.students, 0);
  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View><T v="h1">Batches</T><T v="small">{list.length} batches · {total} students</T></View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/admin/batches/new' as any)} style={{ height: 46, paddingHorizontal: 16, borderRadius: 23, backgroundColor: colors.ink, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="add" size={18} color="#FFF" /><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>New batch</T>
        </Pressable>
      </Row>
      <View style={{ gap: 12, marginTop: 12 }}>
        {list.map((b, bi) => (
          <Card key={b.id} style={{ gap: 10 }}>
            <Row gap={12}>
              <LinearGradient colors={BATCH_G[bi % 4]} style={{ width: 54, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFF', fontSize: 9, fontFamily: fonts.semibold }}>CLASS</Text><Text style={{ color: '#FFF', fontSize: 20, fontFamily: fonts.fun, lineHeight: 22 }}>{b.cls || '–'}</Text>
              </LinearGradient>
              <View style={{ flex: 1 }}><T v="h3">{b.name}</T><T v="small">{[b.course, b.board, b.when].filter(Boolean).join(' · ')}</T></View>
              <IconButton name="trash-outline" label={`Delete ${b.name}`} size={40} tint="#FDECEC" color={colors.red} onPress={async () => {
                if (!(await confirmBox(`Delete the batch “${b.name}”? ${b.students ? `Its ${b.students} student${b.students === 1 ? '' : 's'} stay in the institution, without this batch. ` : ''}Its live classes are removed. Attendance already taken is kept.`))) return;
                try { await api.del(`/admin/batches/${b.id}`); await refreshBatches(); demoNote(`Batch “${b.name}” deleted.`); }
                catch (e: any) { demoNote(e instanceof ApiError ? e.friendly : 'Could not delete the batch.'); }
              }} />
            </Row>
            <Row gap={8}>
              {[[b.students, 'Students'], [b.teachers, 'Teachers'], [b.subjects, 'Subjects']].map(([v, l]) => (
                <View key={l} style={{ flex: 1, borderRadius: 14, backgroundColor: '#F4F7F8', padding: 8 }}><T style={{ fontFamily: fonts.semibold, fontSize: 16 }}>{v}</T><T v="small" style={{ fontSize: 11 }}>{l}</T></View>
              ))}
            </Row>
            <Row gap={8}><Tag text="★ CLASS TEACHER" tone="butter" /><T style={{ fontFamily: fonts.semibold, fontSize: 13 }}>{b.ct}</T></Row>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

type Person = { id: number; name: string };

export function BatchNewScreen() {
  const [step, setStep] = useState(0);
  const [courseId, setCourseId] = useState('');
  const courseList = useApi<{ id: number; title: string; enabled?: boolean; status?: string; madrasa_label?: string | null; format?: string }[]>('/courses');
  const courses = (courseList.data ?? []).filter((c) => c.enabled && c.status !== 'draft');
  const picked = courses.find((c) => String(c.id) === courseId);
  const [name, setName] = useState('Class 5 · Evening');
  const [board, setBoard] = useState('AP board');
  const [cls, setCls] = useState('5');
  const [days, setDays] = useState(['Mo', 'Tu', 'We', 'Th']);
  const [time, setTime] = useState('06:00 PM');
  const [seats, setSeats] = useState('30');
  const people = useApi<{ teachers: Person[]; students: Person[] }>('/admin/batches/people');
  const teachers = people.data?.teachers ?? [];
  const allStudents = people.data?.students ?? [];
  const [students, setStudents] = useState<number[]>([]);
  const [ct, setCt] = useState('');
  const [subjTeachers, setSubjTeachers] = useState<Record<string, string>>({ Arabic: '', Fiqh: '', Quran: '', Thajweed: '' });
  const [busy, setBusy] = useState(false);
  const tOpts = [{ key: '', label: 'Not set' }, ...teachers.map((t) => ({ key: String(t.id), label: t.name }))];
  const create = async () => {
    if (!name.trim() || !days.length) return demoNote('Give the batch a name and pick its class days.');
    setBusy(true);
    try {
      const subject_teachers = Object.fromEntries(Object.entries(subjTeachers).filter(([, v]) => v).map(([k, v]) => [k, Number(v)]));
      await api.post('/admin/batches', { name: name.trim(), ...(picked ? { course_id: picked.id } : { board: board.split(' ')[0], cls }), days, start_time: time, seats: Number(seats) || 30, class_teacher_id: ct ? Number(ct) : null, subject_teachers, student_ids: students });
      await refreshBatches();
      demoNote(`Batch "${name.trim()}" created with ${students.length} students.`);
      router.replace('/admin/batches' as any);
    } catch (e: any) { demoNote(e instanceof ApiError ? e.friendly : e?.message ?? 'Could not create the batch.'); } finally { setBusy(false); }
  };
  return (
    <Screen overlay={<BottomActions>
      {step > 0 ? <Pressable accessibilityRole="button" onPress={() => setStep(step - 1)} style={{ height: 56, paddingHorizontal: 24, borderRadius: 28, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: colors.line, justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold }}>‹ Back</T></Pressable> : null}
      <Pressable accessibilityRole="button" onPress={() => (step < 2 ? setStep(step + 1) : create())} style={{ flex: 1, height: 56, borderRadius: 28, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>{step < 2 ? 'Next →' : busy ? 'Creating…' : 'Create batch'}</T></Pressable>
    </BottomActions>}>
      <T v="h1">Create batch</T>
      <View style={{ marginTop: 12 }}><Stepper steps={['Details', 'Students', 'Teachers']} step={step} onStep={setStep} /></View>
      {step === 0 ? (
        <Panel>
          <Select label="Course" value={courseId} onChange={(v) => { setCourseId(v); const c = courses.find((x) => String(x.id) === v); if (c) setName(`${c.title} · Batch 1`); }}
            options={[{ key: '', label: 'No course · a madrasa class' }, ...courses.map((c) => ({ key: String(c.id), label: c.title }))]} />
          {picked ? <T v="small">{picked.madrasa_label ? `Board and class come from the course: ${picked.madrasa_label}.` : 'This batch is for the course; no board or class needed.'}</T> : null}
          <Input label="Batch name" value={name} onChangeText={setName} />
          {picked ? null : <Row gap={10}><Select label="Board" value={board} options={['AP board', 'EK board', 'General']} onChange={setBoard} /><Select label="Class" value={cls} options={['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '+1', '+2']} onChange={setCls} /></Row>}
          <T v="small" style={{ fontFamily: fonts.medium }}>Class days</T>
          <ToggleChips options={['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']} value={days} onChange={setDays} />
          <Row gap={10}><Input label="Start time" value={time} onChangeText={setTime} /><Input label="Seats" value={seats} onChangeText={setSeats} keyboardType="number-pad" /></Row>
        </Panel>
      ) : step === 1 ? (
        <Panel title={`Students · ${students.length} of ${seats}`} right={<Pressable accessibilityRole="button" onPress={() => setStudents(students.length ? [] : allStudents.slice(0, Number(seats) || 30).map((x) => x.id))}><T style={{ color: colors.teal, fontFamily: fonts.semibold }}>{students.length ? 'Clear' : 'Select all'}</T></Pressable>}>
          {!allStudents.length ? <T v="small">No students in your institution yet. Add them with Bulk add or Admissions.</T> : null}
          {allStudents.map(({ id: sid, name: s }, i) => {
            const on = students.includes(sid);
            return (
              <Pressable key={s} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => setStudents(on ? students.filter((x) => x !== sid) : [...students, sid])} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: TINTS[i % 5][0], alignItems: 'center', justifyContent: 'center' }}><T style={{ color: TINTS[i % 5][1], fontFamily: fonts.semibold, fontSize: 12 }}>{initials(s)}</T></View>
                <T style={{ flex: 1 }}>{s}</T>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.violet : colors.line} />
              </Pressable>
            );
          })}
        </Panel>
      ) : (
        <Panel title="Teachers">
          <Select label="Class teacher" value={ct} options={tOpts} onChange={setCt} />
          {Object.keys(subjTeachers).map((s) => <Select key={s} label={s} value={subjTeachers[s]} options={tOpts} onChange={(v) => setSubjTeachers({ ...subjTeachers, [s]: v })} />)}
        </Panel>
      )}
      <View style={{ height: 80 }} />
    </Screen>
  );
}

/* ---------- Teachers & Classes ---------- */
const STAFF = [['Ustad Ahmed', 'Arabic, Akhlaq · 4 classes', 'Active'], ['Ayisha Miss', 'Fiqh, Quran · 5 classes', 'Active'], ['Safwan Usthad', 'Thajweed · 6 classes', 'Active'], ['Noushad K', 'Fiqh · 2 classes', 'On leave']] as const;
export function TeachersClassesScreen() {
  const [tab, setTab] = useState<'teachers' | 'classes'>('teachers');
  const list = useBatches();
  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h1">Teachers & Classes</T>
        <IconButton name="add" label="Add teacher" size={52} tint={colors.ink} color="#FFF" onPress={() => demoNote('Demo: add a teacher with their phone number; they get a login by SMS.')} />
      </Row>
      <Pressable accessibilityRole="button" onPress={() => router.push('/admin/batches' as any)} style={{ marginTop: 12 }}>
        <LinearGradient colors={['#5B43E0', '#9B7BE8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 22, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="people-outline" size={24} color="#FFF" />
          <View style={{ flex: 1 }}><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>Batches · {list.length}</T><T style={{ color: '#EDE7FF', fontSize: 12 }}>Group students, assign teachers & class teacher</T></View>
          <View style={{ backgroundColor: '#FFF', borderRadius: 16, height: 32, paddingHorizontal: 14, justifyContent: 'center' }}><T style={{ color: colors.violet, fontFamily: fonts.semibold }}>Open</T></View>
        </LinearGradient>
      </Pressable>
      <Row style={{ marginTop: 12, borderBottomWidth: 1.5, borderBottomColor: colors.line }}>
        {([['teachers', 'Teachers · 18'], ['classes', `Classes · ${list.length}`]] as const).map(([k, l]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)} style={{ flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: tab === k ? 2.5 : 0, borderBottomColor: colors.teal, marginBottom: -1.5 }}>
            <T style={{ color: tab === k ? colors.teal : colors.muted, fontFamily: tab === k ? fonts.semibold : fonts.regular }}>{l}</T>
          </Pressable>
        ))}
      </Row>
      {tab === 'teachers' ? (
        <>
          <Card style={{ marginTop: 12, gap: 10 }}>
            <Row gap={10}>
              <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: colors.butter[0], alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold, color: colors.butter[1] }}>1</T></View>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.pink[0], alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold, color: colors.pink[1] }}>SU</T></View>
              <View style={{ flex: 1 }}><T v="h3">Safwan Usthad</T><T v="small">Top teacher · October</T></View>
              <IconButton name="chevron-forward" label="Open Safwan Usthad" size={40} tint="#F1F4F5" onPress={() => demoNote('Demo: teacher details and timetable open here.')} />
            </Row>
            <Row style={{ borderTopWidth: 1, borderTopColor: '#EEF3F5', paddingTop: 8 }}>
              {[['Classes', '6'], ['Students', '142'], ['On time', '98%']].map(([k, v]) => <View key={k} style={{ flex: 1 }}><T v="small">{k}</T><T v="h3">{v}</T></View>)}
            </Row>
          </Card>
          <T v="h2" style={{ marginTop: 16, marginBottom: 8 }}>All teachers</T>
          <View style={{ gap: 8 }}>
            {STAFF.map(([n, sub, st], i) => (
              <Card key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: TINTS[(i + 1) % 5][0], alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold, color: TINTS[(i + 1) % 5][1] }}>{initials(n)}</T></View>
                <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold }}>{n}</T><T v="small">{sub}</T></View>
                <Status text={st} />
              </Card>
            ))}
          </View>
        </>
      ) : (
        <View style={{ gap: 8, marginTop: 12 }}>
          {list.map((b, bi) => (
            <Card key={b.id} onPress={() => router.push('/admin/batches' as any)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <LinearGradient colors={BATCH_G[bi % 4]} style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#FFF', fontFamily: fonts.fun, fontSize: 17 }}>{b.cls}</Text></LinearGradient>
              <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold }}>{b.name}</T><T v="small">{b.students} students · class teacher {b.ct}</T></View>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

/* ---------- Course editor (admin: send for approval · super: publish) ---------- */
const COURSE_COLOURS = ['#7B5CF0', '#22A86B', '#1F8AA8', '#E0368C', '#F08A24', '#3B2FA8'];
const LETTER: Record<string, string> = { Arabic: 'ع', Quran: 'ق', Fiqh: 'ف', Seerah: 'س', Hifz: 'ح', 'Duas & Adkar': 'د' };

export function CourseEditorScreen({ mode, id }: { mode: 'admin' | 'super'; id?: string }) {
  const editing = mode === 'super' && !!id && /^\d+$/.test(id);
  const existing = useApi<BCourse>(editing ? `/super/courses/${id}` : null);
  const [course, setCourse] = useState<BCourse | null>(null);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState('');
  const [visible, setVisible] = useState(mode === 'admin' ? 'My institution only' : 'All institutions');
  const [level, setLevel] = useState('Beginner');
  // Super admin: which institutions (tenants) get the course.
  const tenants = useApi<{ id: number; name: string }[]>(mode === 'super' ? '/super/tenants' : null).data ?? [];
  const [tenantIds, setTenantIds] = useState<number[]>([]);
  const toggleTenant = (tid: number) => setTenantIds((l) => (l.includes(tid) ? l.filter((x) => x !== tid) : [...l, tid]));
  const [colour, setColour] = useState(COURSE_COLOURS[0]);
  const [logo, setLogo] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<{ uri: string; name?: string; mimeType?: string; file?: File } | null>(null);
  const pickLogo = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'], copyToCacheDirectory: true });
    const f = r.canceled ? null : r.assets?.[0];
    if (!f) return;
    if (f.size && f.size > 2 * 1024 * 1024) return demoNote('That image is over 2 MB. Please pick a smaller one.');
    setLogo(f.uri);
    setLogoFile(f as any);
  };
  // Course thumbnail: the picture on the course card (replaces the old colour choice).
  const [thumb, setThumb] = useState<string | null>(null);
  const [thumbFile, setThumbFile] = useState<{ uri: string; name?: string; mimeType?: string; file?: File } | null>(null);
  const [thumbRemoved, setThumbRemoved] = useState(false);
  const pickThumb = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['image/png', 'image/jpeg', 'image/webp'], copyToCacheDirectory: true });
    const f = r.canceled ? null : r.assets?.[0];
    if (!f) return;
    if (f.size && f.size > 4 * 1024 * 1024) return demoNote('That image is over 4 MB. Please pick a smaller one.');
    setThumb(f.uri); setThumbFile(f as any); setThumbRemoved(false);
  };
  // Madrasa Support courses are for one board, syllabus and class.
  const [boardId, setBoardId] = useState('');
  const [syllabus, setSyllabus] = useState<'general' | 'english'>('general');
  const [classId, setClassId] = useState('');
  const isMadrasa = cat === 'Madrasa Support';
  const boardList = useApi<Board[]>(isMadrasa ? '/boards' : null);
  const classList = useApi<SchoolClass[]>(isMadrasa && boardId ? `/boards/${boardId}/classes?syllabus=${syllabus}` : null);
  const [trialLessons, setTrialLessons] = useState('2');
  // Recorded lessons, or live classes only (a weekly timetable and a meeting link).
  const [format, setFormat] = useState<'recorded' | 'live'>('recorded');
  const [meetUrl, setMeetUrl] = useState('');
  const [liveProvider, setLiveProvider] = useState<'livekit' | 'meet'>('livekit');
  const [pricing, setPricing] = useState<'free' | 'once' | 'monthly'>('once');
  const [price, setPrice] = useState('');
  const [offer, setOffer] = useState('');
  const [trial, setTrial] = useState('7 days');
  const [freeForSubs, setFreeForSubs] = useState(true);
  // Institution admins list lesson titles; they become the course's lessons once approved.
  const [lessons, setLessons] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= lessons.length) return; const l = [...lessons]; [l[i], l[j]] = [l[j], l[i]]; setLessons(l); };

  // Editing: fill the form once from the saved course.
  useEffect(() => {
    const c = existing.data;
    if (!c || course) return;
    setCourse(c);
    setTitle(c.title); setDesc(c.description ?? ''); setCat(c.category); setLevel(c.level);
    setColour(COURSE_COLOURS.includes(c.cover) ? c.cover : COURSE_COLOURS[0]); setLogo(c.logo_url ?? null);
    setVisible(c.audience === 'selected' ? 'Selected institutions' : c.audience === 'guests' ? 'Guests only' : 'All institutions'); setTenantIds(c.tenant_ids);
    setPricing(c.is_free ? 'free' : c.price_period === 'monthly' ? 'monthly' : 'once');
    setPrice(c.price != null ? String(c.price) : ''); setOffer(c.offer_price != null ? String(c.offer_price) : '');
    setTrial(!c.trial_days ? 'None' : `${c.trial_days} days`); setFreeForSubs(c.free_for_subscribers ?? true);
    setFormat(c.format === 'live' ? 'live' : 'recorded'); setMeetUrl(c.meet_url ?? ''); setLiveProvider(c.live_provider === 'meet' ? 'meet' : 'livekit');
    setThumb(c.thumbnail_url ?? null); setTrialLessons(String(c.trial_lessons ?? 0));
    setBoardId(c.board_id ? String(c.board_id) : ''); setSyllabus(c.syllabus === 'english' ? 'english' : 'general'); setClassId(c.class_id ? String(c.class_id) : '');
  }, [existing.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const details = () => {
    const priceN = pricing === 'free' ? null : Number(price) || null;
    const offerN = pricing === 'free' ? null : Number(offer) || null;
    return {
      title: title.trim(), description: desc.trim() || null, category: cat, level, cover: colour, is_free: pricing === 'free', price: priceN, offer_price: offerN,
      price_period: pricing === 'monthly' ? 'monthly' : 'once', trial_days: trial === 'None' ? 0 : parseInt(trial, 10), free_for_subscribers: freeForSubs,
      trial_lessons: Math.max(0, Math.min(50, parseInt(trialLessons, 10) || 0)),
      board_id: isMadrasa ? Number(boardId) || null : null, syllabus: isMadrasa ? syllabus : null, class_id: isMadrasa ? Number(classId) || null : null,
      ...(mode === 'super' ? { format, live_provider: liveProvider, meet_url: format === 'live' ? meetUrl.trim() || null : null } : {}),
      audience: visible === 'Selected institutions' ? 'selected' : visible === 'Guests only' ? 'guests' : 'all', tenant_ids: visible === 'Selected institutions' ? tenantIds : [],
    };
  };
  const check = () => {
    if (!title.trim()) return 'Give the course a name.';
    if (!desc.trim()) return 'Add a short description.';
    if (!cat) return 'Choose a category.';
    if (mode === 'admin' && !lessons.some((l) => l.trim())) return 'Add at least one lesson.';
    if (pricing !== 'free') {
      const p = Number(price);
      if (!price.trim() || !(p > 0)) return 'Enter the course price.';
      if (offer.trim() && !(Number(offer) > 0 && Number(offer) < p)) return 'The offer price must be less than the price.';
    }
    if (isMadrasa && (!boardId || !classId)) return 'Choose the board, syllabus and class for this Madrasa Support course.';
    if (format === 'live' && liveProvider === 'meet' && meetUrl.trim() && !/^https:\/\/\S+$/.test(meetUrl.trim())) return 'The meeting link should start with https://';
    if (mode === 'super' && visible === 'Selected institutions' && !tenantIds.length) return 'Pick at least one institution for this course.';
    return null;
  };

  const submit = async (status?: 'draft' | 'published') => {
    const problem = check();
    if (problem) return demoNote(problem);
    setBusy(true);
    try {
      if (mode === 'admin') {
        const d = details();
        const row = await requestApproval({ title: d.title, description: d.description ?? undefined, category: cat, level, cover: colour, visibility: visible === 'My institution only' ? 'madrasa' : 'all',
          is_free: d.is_free, price: d.price, offer_price: d.offer_price, lessons: lessons.map((l) => l.trim()).filter(Boolean), logo_url: logo,
          trial_days: d.trial_days, trial_lessons: d.trial_lessons, board_id: d.board_id, syllabus: d.syllabus, class_id: d.class_id });
        if (logoFile) await uploadLogo(`/admin/courses/${row.id}/logo`, logoFile);
        if (thumbFile) await uploadLogo(`/admin/courses/${row.id}/thumbnail`, thumbFile, 'thumbnail');
        demoNote('Sent to Noon Learn for approval. Students see it once it is approved.');
        router.replace('/admin/courses' as any);
        return;
      }
      if (!editing) {
        // New course: save it as a draft, then add subjects and lessons on its own page.
        const c = await api.post<{ id: number }>('/super/courses', { ...details(), status: 'draft', logo_url: logo });
        if (logoFile) await uploadLogo(`/super/courses/${c.id}/logo`, logoFile);
        if (thumbFile) await uploadLogo(`/super/courses/${c.id}/thumbnail`, thumbFile, 'thumbnail');
        router.replace(`/super/courses/${c.id}` as any);
        return;
      }
      const c = await api.put<BCourse>(`/super/courses/${id}`, { ...details(), ...(status ? { status } : {}) });
      if (logoFile) { await uploadLogo(`/super/courses/${id}/logo`, logoFile); setLogoFile(null); }
      if (thumbFile) { await uploadLogo(`/super/courses/${id}/thumbnail`, thumbFile, 'thumbnail'); setThumbFile(null); }
      else if (thumbRemoved) { await api.post(`/super/courses/${id}/thumbnail`, { remove: true }); setThumbRemoved(false); }
      setCourse((old) => (old ? { ...old, status: c.status } : old));
      demoNote(status === 'published' ? 'Course published. Students can see it now.' : status === 'draft' ? 'Course moved to drafts. Students no longer see it.' : 'Changes saved.');
    } catch (e: any) { demoNote(e instanceof ApiError ? e.friendly : e?.message ?? 'Could not save the course.'); } finally { setBusy(false); }
  };

  if (editing && !course) return <Screen>{existing.error ? <T style={{ color: colors.red }}>{existing.error}</T> : <T v="small">Loading the course…</T>}</Screen>;
  const published = course?.status === 'published';
  const lessonCount = course ? course.lessons.length : lessons.length;
  const firstLesson = course ? course.lessons[0]?.title : lessons[0];

  const ghost = { height: 56, paddingHorizontal: 22, borderRadius: 28, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: colors.line, justifyContent: 'center' as const };
  const solid = { flex: 1, height: 56, borderRadius: 28, backgroundColor: colors.ink, alignItems: 'center' as const, justifyContent: 'center' as const, opacity: busy ? 0.7 : 1 };
  return (
    <Screen overlay={<BottomActions>
      {editing ? (
        <>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => submit()} style={ghost}><T style={{ fontFamily: fonts.semibold }}>Save changes</T></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => submit(published ? 'draft' : 'published')} style={[solid, published ? { backgroundColor: '#FFF', borderWidth: 1.5, borderColor: colors.red } : null]}>
            <T style={{ color: published ? colors.red : '#FFF', fontFamily: fonts.semibold }}>{busy ? 'Saving…' : published ? 'Unpublish' : 'Publish course'}</T>
          </Pressable>
        </>
      ) : (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => submit()} style={solid}><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>{busy ? 'Saving…' : mode === 'admin' ? 'Send for approval' : 'Save & add lessons'}</T></Pressable>
      )}
    </BottomActions>}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h1" style={{ flex: 1 }}>{editing ? 'Edit course' : 'Create course'}</T>
        <Tag text={published ? 'Published' : 'Draft'} tone={published ? 'mint' : 'butter'} />
      </Row>
      {mode === 'admin' ? (
        <View style={{ marginTop: 10, backgroundColor: '#FFF4CC', borderRadius: 18, padding: 12, flexDirection: 'row', gap: 10 }}>
          <Ionicons name="shield-checkmark-outline" size={20} color="#6A4D00" />
          <T style={{ flex: 1, fontSize: 13, color: '#6A4D00' }}>New courses go to <T style={{ fontFamily: fonts.semibold, color: '#6A4D00' }}>Noon Learn (super admin)</T> for approval before students can see them.</T>
        </View>
      ) : null}
      <LinearGradient colors={[colour, '#B49CFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ marginTop: 12, height: 150, borderRadius: 26, padding: 16, overflow: 'hidden' }}>
        {thumb ? <><Image source={{ uri: thumb }} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} resizeMode="cover" /><LinearGradient colors={['transparent', 'rgba(0,0,0,0.55)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 90 }} /></> : null}
        <View style={{ alignSelf: 'flex-start', backgroundColor: '#FFF', borderRadius: 10, paddingHorizontal: 8, height: 22, justifyContent: 'center' }}><T style={{ fontSize: 10, fontFamily: fonts.semibold, color: colour }}>{cat}·{level}</T></View>
        {thumb ? null : <T style={{ position: 'absolute', right: 24, top: 6, fontFamily: fonts.arabic, fontSize: 70, color: 'rgba(255,255,255,0.9)' }}>{LETTER[cat] ?? (title[0] || 'N')}</T>}
        <Text style={{ marginTop: 'auto', fontFamily: fonts.fun, fontSize: 22, color: '#FFF' }} numberOfLines={1}>{title || 'Course name'}</Text>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ color: '#EDE7FF', fontSize: 12 }}>{lessonCount} lessons · student card preview</T>
          <View style={{ backgroundColor: '#FFF', borderRadius: 12, paddingHorizontal: 10, height: 26, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {pricing === 'free' ? <T style={{ fontFamily: fonts.semibold, fontSize: 13 }}>Free</T> : <>{offer ? <T style={{ textDecorationLine: 'line-through', color: colors.muted, fontSize: 11 }}>₹{price}</T> : null}<T style={{ fontFamily: fonts.semibold, fontSize: 13 }}>₹{offer || price}{pricing === 'monthly' ? '/mo' : ''}</T></>}
          </View>
        </Row>
      </LinearGradient>
      <Panel title="Course details">
        <Input label="Course name" value={title} onChangeText={setTitle} />
        <Input label="Short description" value={desc} onChangeText={setDesc} multiline />
        {mode === 'super' ? (
          <View style={{ gap: 8 }}>
            <T v="small" style={{ fontFamily: fonts.medium }}>Course type</T>
            <ChoiceChips value={format} onChange={setFormat} options={[{ key: 'recorded', label: 'Recorded lessons' }, { key: 'live', label: 'Live classes only' }]} />
            {format === 'live' ? (
              <>
                <T v="small" style={{ fontFamily: fonts.medium }}>Where the class happens</T>
                <ChoiceChips value={liveProvider} onChange={setLiveProvider} options={[{ key: 'livekit', label: 'Noon Live (inside the app)' }, { key: 'meet', label: 'Google Meet link' }]} />
                {liveProvider === 'livekit' ? (
                  <T v="small">Children join inside Noon: no Google account and no link to share. Only students of this course get in. You can mute or remove anyone, and attendance is marked by itself. Open the course at class time and press Start class.</T>
                ) : (
                  <>
                    <Input label="Meeting link (Google Meet, Zoom…)" value={meetUrl} onChangeText={setMeetUrl} placeholder="https://meet.google.com/abc-defg-hij" autoCapitalize="none" keyboardType="url" />
                    <T v="small">Students get this link only when a class is about to start, and only after joining the course.</T>
                  </>
                )}
              </>
            ) : null}
          </View>
        ) : null}
        <Row gap={10} style={{ alignItems: 'flex-start' }}><CategoryField value={cat} onChange={setCat} manage={mode === 'super'} /><Select label="Visible to" value={visible} options={mode === 'admin' ? ['My institution only', 'All Noon Learn'] : ['All institutions', 'Selected institutions', 'Guests only']} onChange={setVisible} /></Row>
        {mode === 'super' ? (visible === 'Selected institutions' ? (
          <View style={{ gap: 8 }}>
            <T v="small" style={{ fontFamily: fonts.medium }}>Institutions · {tenantIds.length ? `${tenantIds.length} picked` : 'pick one or more'}</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {tenants.map((t) => {
                const on = tenantIds.includes(t.id);
                return (
                  <Pressable key={t.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={t.name} onPress={() => toggleTenant(t.id)}
                    style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1.5, borderColor: on ? colors.violet : colors.line, backgroundColor: on ? '#F1EDFF' : '#FFF', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={16} color={on ? colors.violet : colors.muted} /><T style={{ fontSize: 13, fontFamily: fonts.medium }}>{t.name}</T>
                  </Pressable>
                );
              })}
              {!tenants.length ? <T v="small">No institutions yet.</T> : null}
            </Row>
            <T v="small">Only students of these institutions see the course. It is switched on for them straight away.</T>
          </View>
        ) : <T v="small">{visible === 'Guests only' ? 'Only guests exploring the free app. Institution students do not see it.' : 'Switched on for every institution, and guests can see it too.'}</T>) : null}
        {isMadrasa ? (
          <View style={{ gap: 10, backgroundColor: '#EAF6F3', borderRadius: 18, padding: 12 }}>
            <T style={{ fontFamily: fonts.semibold }}>Madrasa Support · who is this course for?</T>
            <T v="small">Students see it under their own board, syllabus and class.</T>
            <Select label="Board" value={boardId || '0'} options={[{ key: '0', label: 'Choose board' }, ...(boardList.data ?? []).map((b) => ({ key: String(b.id), label: `${b.name}${b.full_name ? ` – ${b.full_name}` : ''}` }))]}
              onChange={(v) => { setBoardId(v === '0' ? '' : v); setClassId(''); }} />
            <ChoiceChips value={syllabus} onChange={(v) => { setSyllabus(v); setClassId(''); }} options={[{ key: 'general', label: 'General Madrasa Syllabus' }, { key: 'english', label: 'English Medium Madrasa Syllabus' }]} />
            {boardId ? (
              <View style={{ gap: 6 }}>
                <T v="small" style={{ fontFamily: fonts.medium }}>Class</T>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  {(classList.data ?? []).map((c) => {
                    const on = String(c.id) === classId;
                    return (
                      <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`Class ${c.label}`} accessibilityState={{ selected: on }} onPress={() => setClassId(String(c.id))}
                        style={{ minWidth: 48, height: 44, paddingHorizontal: 10, borderRadius: 14, backgroundColor: on ? colors.teal : '#FFF', borderWidth: 1.5, borderColor: on ? colors.teal : colors.line, alignItems: 'center', justifyContent: 'center' }}>
                        <T style={{ fontFamily: fonts.semibold, color: on ? '#FFF' : colors.ink }}>{c.label}</T>
                      </Pressable>
                    );
                  })}
                  {classList.data && !classList.data.length ? <T v="small">No classes in this syllabus yet. Add them under Madrasa Support.</T> : null}
                </Row>
              </View>
            ) : null}
          </View>
        ) : null}
        <T v="small" style={{ fontFamily: fonts.medium }}>Level</T>
        <ChoiceChips value={level} onChange={setLevel} options={['Beginner', 'Middle', 'Advanced'].map((k) => ({ key: k, label: k }))} />
      </Panel>
      <Panel title="Course logo" right={<T v="small">shown on the student's Classroom card</T>}>
        <Row gap={14}>
          <View style={{ width: 110, height: 110, borderRadius: 24, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', padding: 6 }}>
            <CourseLogo title={title || 'Course'} logo={logo} category={cat} size={100} />
          </View>
          <View style={{ flex: 1, gap: 8 }}>
            <Pressable accessibilityRole="button" onPress={pickLogo} style={{ height: 46, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.teal, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Ionicons name="cloud-upload-outline" size={18} color={colors.teal} /><T style={{ color: colors.teal, fontFamily: fonts.semibold, fontSize: 13 }}>{logo ? 'Change logo' : 'Upload logo'}</T>
            </Pressable>
            <ImageHint kind="logo" />
            {logo ? <Pressable accessibilityRole="button" onPress={() => { setLogo(null); setLogoFile(null); }}><T v="small" style={{ color: colors.red }}>Remove logo</T></Pressable> : null}
            <T v="small">Square PNG or JPG, at least 512 × 512, max 2 MB. A transparent background looks best.</T>
          </View>
        </Row>
        {/* Live preview of the Classroom card */}
        <LinearGradient colors={['#5B43E0', '#9B7BE8', '#D59BE0']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 22, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T style={{ color: '#EDE7FF', fontFamily: fonts.semibold, fontSize: 10 }}>CURRENT LESSON</T>
            <T style={{ color: '#EDE7FF', fontSize: 12 }}>{cat} · Lesson 01</T>
            <T style={{ color: '#FFF', fontFamily: fonts.fun, fontSize: 20 }} numberOfLines={1}>{firstLesson || 'First lesson'}</T>
            <View style={{ marginTop: 6, alignSelf: 'flex-start', backgroundColor: '#FFF', borderRadius: 14, height: 28, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}><Ionicons name="videocam" size={12} color="#46308A" /><T style={{ fontFamily: fonts.fun, fontSize: 12, color: '#46308A' }}>Join Class</T></View>
          </View>
          <View style={{ width: 84, height: 84, borderRadius: 18, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' }}><CourseLogo title={title || 'Course'} logo={logo} category={cat} size={76} /></View>
        </LinearGradient>
      </Panel>
      <Panel title="Course thumbnail" right={<T v="small">the picture on the course card</T>}>
        <Pressable accessibilityRole="button" accessibilityLabel={thumb ? 'Change thumbnail' : 'Upload thumbnail'} onPress={pickThumb}
          style={{ width: '100%', maxWidth: 420, aspectRatio: 16 / 9, borderRadius: 20, overflow: 'hidden', borderWidth: 1.5, borderStyle: thumb ? 'solid' : 'dashed', borderColor: thumb ? colors.line : colors.teal, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5FAFA' }}>
          {thumb ? <Image source={{ uri: thumb }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="Course thumbnail" />
            : <View style={{ alignItems: 'center', gap: 6 }}><Ionicons name="image-outline" size={30} color={colors.teal} /><T style={{ color: colors.teal, fontFamily: fonts.semibold }}>Upload thumbnail</T></View>}
        </Pressable>
        <Row gap={14}>
          {thumb ? <Pressable accessibilityRole="button" onPress={pickThumb}><T v="small" style={{ color: colors.teal, fontFamily: fonts.semibold }}>Change</T></Pressable> : null}
          {thumb ? <Pressable accessibilityRole="button" onPress={() => { setThumb(null); setThumbFile(null); setThumbRemoved(true); }}><T v="small" style={{ color: colors.red }}>Remove</T></Pressable> : null}
        </Row>
        <ImageHint kind="thumbnail" />
      </Panel>
      <Panel title="Pricing" right={<T v="small">shown on the course card</T>}>
        <ChoiceChips value={pricing} onChange={setPricing} options={[{ key: 'free', label: 'Free' }, { key: 'once', label: 'One-time' }, { key: 'monthly', label: 'Monthly' }]} />
        {pricing !== 'free' ? <Row gap={10}><Input label="Course price (₹)" value={price} onChangeText={setPrice} keyboardType="number-pad" placeholder="e.g. 1499" /><Input label="Offer price (optional)" value={offer} onChangeText={setOffer} keyboardType="number-pad" placeholder="Less than the price" /></Row> : null}
        {pricing !== 'free' ? (format === 'live' ? (
          <>
            <Select label="Free trial (live classes)" value={trial} options={['None', '1 days', '3 days', '7 days', '14 days', '30 days']} onChange={setTrial} />
            <T v="small">New students can join the live classes free for these days, then they pay to continue.</T>
          </>
        ) : (
          <>
            <Input label="Free lessons (trial)" value={trialLessons} onChangeText={(v) => setTrialLessons(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="e.g. 2" />
            <T v="small">The first {Number(trialLessons) || 0} lesson{Number(trialLessons) === 1 ? '' : 's'} open free. The rest unlock after payment.{mode === 'super' ? ' You can also mark single lessons as “Free preview”.' : ''}</T>
          </>
        )) : null}
        <Row style={{ justifyContent: 'space-between' }}><T style={{ flex: 1, fontSize: 14 }}>Free for students of subscribed institutions</T>
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: freeForSubs }} onPress={() => setFreeForSubs(!freeForSubs)} style={{ width: 50, height: 30, borderRadius: 15, backgroundColor: freeForSubs ? colors.green : '#D2E1E5', padding: 3, alignItems: freeForSubs ? 'flex-end' : 'flex-start' }}><View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFF' }} /></Pressable>
        </Row>
        <T v="small">Students pay in the app (UPI / card). {mode === 'admin' ? 'Revenue share: 70% institution · 30% Noon Learn.' : 'Payments go to Noon Learn.'}</T>
      </Panel>
      {mode === 'super' ? (
        course && format === 'live' ? <LiveTimetable courseId={course.id} />
        : course ? <CourseStructure course={course} onChange={setCourse} /> : (
          <Panel title={format === 'live' ? 'Live class timetable' : 'Subjects & lessons'} style={{ marginBottom: 100 }}>
            <Row gap={10} style={{ backgroundColor: '#F1EDFF', borderRadius: 18, padding: 12 }}>
              <Ionicons name="information-circle-outline" size={22} color={colors.violet} />
              <T style={{ flex: 1, fontSize: 14 }}>{format === 'live'
                ? <>First save the course details with <T style={{ fontFamily: fonts.semibold }}>Save & add lessons</T>. Then set the class times: every day or chosen days, at one or more times.</>
                : <>First save the course details with <T style={{ fontFamily: fonts.semibold }}>Save & add lessons</T>. Then you add subjects (optional) and lessons, and each lesson's videos, audios, PDFs and HTML.</>}</T>
            </Row>
          </Panel>
        )
      ) : (
        <Panel title="Lessons" right={<T v="small">{lessons.length} lessons</T>} style={{ marginBottom: 90 }}>
          <T v="small">Noon Learn adds the videos and notes to these lessons when it approves the course.</T>
          {lessons.map((l, i) => (
            <Row key={i} gap={8} style={{ borderRadius: 18, borderWidth: 1.5, borderColor: '#D9CCF7', padding: 8 }}>
              <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: colors.violet, alignItems: 'center', justifyContent: 'center' }}><T style={{ color: '#FFF', fontFamily: fonts.semibold }}>{i + 1}</T></View>
              <View style={{ flex: 1 }}><Input value={l} onChangeText={(v) => setLessons(lessons.map((x, k) => (k === i ? v : x)))} accessibilityLabel={`Lesson ${i + 1} title`} placeholder="Lesson title" /></View>
              <IconButton name="chevron-up" label={`Move lesson ${i + 1} up`} size={30} tint="transparent" onPress={() => move(i, -1)} />
              <IconButton name="chevron-down" label={`Move lesson ${i + 1} down`} size={30} tint="transparent" onPress={() => move(i, 1)} />
              <IconButton name="trash-outline" label={`Remove lesson ${i + 1}`} size={30} tint="transparent" color={colors.red} onPress={() => setLessons(lessons.filter((_, k) => k !== i))} />
            </Row>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setLessons([...lessons, ''])}
            style={{ height: 50, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B49CFF', alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ color: colors.violet, fontFamily: fonts.semibold }}>+ Add lesson</T>
          </Pressable>
        </Panel>
      )}
    </Screen>
  );
}

/* ---------- Admin profile & settings ---------- */
export function AdminProfileScreen() {
  const { user } = useAuth();
  const students = useApi<unknown[]>('/admin/students').data;
  const teachers = useApi<unknown[]>('/admin/teachers').data;
  const leads = useApi<{ status: string }[]>('/admin/leads').data;
  const open = leads?.filter((l) => !['admitted', 'lost'].includes(l.status)).length;
  return (
    <RoleProfileScreen g={['#5B43E0', '#9B7BE8']} sub={`Institute admin · ${user?.tenant_name ?? ''}`} pill="Admin · Full access"
      stats={[[String(students?.length ?? '–'), 'Students'], [String(teachers?.length ?? '–'), 'Teachers'], [String(open ?? '–'), 'Open enquiries']]} chipsTitle="My institution"
      chips={[{ text: user?.tenant_name ?? 'My institution', tint: colors.lav }, ...(user?.tenant_code ? [{ text: `Code ${user.tenant_code}`, tint: colors.sky }] : []), { text: 'Admissions · Live classes', tint: colors.mint }]}
      rows={profileRows(user)}
      tiles={[
        { label: 'Institution info', icon: 'business-outline', tint: colors.lav, href: '/admin/settings?tab=school' },
        { label: 'Batches', icon: 'people-outline', tint: colors.sky, href: '/admin/batches' },
        { label: 'Subscription', icon: 'card-outline', tint: colors.butter, note: 'Coming soon: your Institution Pro plan and invoices show here.' },
        { label: 'Settings', icon: 'settings-outline', tint: colors.mint, href: '/admin/settings?tab=system' },
      ]} settingsHref="/admin/settings" />
  );
}

export const AdminCourseNewScreen = () => <CourseEditorScreen mode="admin" />;
export const SuperCourseNewScreen = () => <CourseEditorScreen mode="super" />;
export function SuperCourseEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CourseEditorScreen key={id} mode="super" id={id} />;
}
