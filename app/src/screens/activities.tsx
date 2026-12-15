// Activities: an HTML page children do in the app (draw, write and colour with the Noon kit) and/or a PDF to print.
// Children hand in the finished page or a photo of the paper; teachers check it with a pen, marks, a comment, a voice note, or ask to redo.
import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as DocumentPicker from 'expo-document-picker';
import { Button, Empty, Grid, Loading, Row, Screen, T } from '@/components/ui';
import { BottomActions, ChoiceChips, Input, Panel } from '@/components/kit2';
import { Chips } from '@/components/kit';
import { PdfViewer } from '@/components/PdfViewer';
import { ImageHint } from '@/components/ImageHint';
import { api, ApiError } from '@/lib/api';
import { useApi } from '@/lib/useApi';
import { useBase } from '@/lib/useBase';
import { useLayout } from '@/lib/useLayout';
import { confirmBox, say } from '@/lib/dialog';
import { colors, fonts, scriptFont } from '@/theme/tokens';
import { StatusChip } from './workbooks';

type Status = 'submitted' | 'reviewed' | 'redo';
export type Activity = {
  id: number; title: string; subject: string | null; description: string | null; thumbnail_url: string | null; has_html: boolean; has_pdf: boolean;
  mine?: { status: Status; marks_obtained: number | null; marks_out_of: number | null; at: string } | null;
  // super admin only
  course_ids?: number[]; status?: 'live' | 'draft'; to_check?: number; updated?: string; deleted_at?: string | null;
};
export type Submission = {
  id: number; activity_id: number; source: 'online' | 'upload'; mime: string | null; file_name: string | null; status: Status;
  marks_obtained: number | null; marks_out_of: number | null; comment: string | null; at: string; reviewed_at: string | null;
  voice_url: string | null; view_url: string | null; file_url: string | null; has_review_copy: boolean;
  activity?: string | null; subject?: string | null; student?: string | null; admission_no?: string | null; class?: string | null;
};
type Detail = Activity & { html_url: string | null; pdf_url: string | null; can_submit: boolean; mine: Submission[] };
type Picked = { uri: string; name?: string; mimeType?: string; size?: number; file?: File };

const GRADS: [string, string][] = [['#FF7EC4', '#C2307E'], ['#7D9BFF', '#4255E0'], ['#3DD9A8', '#0E7A50'], ['#FFB547', '#E07B0E'], ['#B05CF0', '#7B2FD8']];
const SANDBOX = 'allow-scripts allow-pointer-lock allow-modals allow-forms';
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const marksText = (s: { marks_obtained: number | null; marks_out_of: number | null }) => (s.marks_obtained != null ? `${+s.marks_obtained}${s.marks_out_of ? `/${+s.marks_out_of}` : ''}` : null);
const appendFile = (fd: FormData, key: string, f: Picked) => {
  if (Platform.OS === 'web' && f.file) fd.append(key, f.file);
  else fd.append(key, { uri: f.uri, name: f.name ?? key, type: f.mimeType ?? 'application/octet-stream' } as any);
};
const friendly = (e: unknown, fallback: string) => (e instanceof ApiError ? e.friendly : e instanceof Error ? e.message : fallback);

/** Talk to the kit inside the page: send a command and (optionally) wait for its answer. */
function askFrame(frame: HTMLIFrameElement | null, type: string, waitFor?: string, ms = 15000): Promise<any> {
  return new Promise((ok, no) => {
    const w = frame?.contentWindow;
    if (!w) return no(new Error('The activity is not open yet.'));
    if (!waitFor) { w.postMessage({ noon: 1, type }, '*'); return ok(null); }
    const on = (e: MessageEvent) => {
      if (e.source !== w || !e.data?.noon) return;
      if (e.data.type !== waitFor && e.data.type !== 'snapshot-error') return;
      clearTimeout(t); window.removeEventListener('message', on);
      if (e.data.type === waitFor) ok(e.data); else no(new Error(e.data.message || 'Could not read the page.'));
    };
    const t = setTimeout(() => { window.removeEventListener('message', on); no(new Error('The page did not answer. Please try again.')); }, ms);
    window.addEventListener('message', on);
    w.postMessage({ noon: 1, type }, '*');
  });
}

function Frame({ url, frameRef, height, title }: { url: string; frameRef?: React.MutableRefObject<HTMLIFrameElement | null>; height: number; title: string }) {
  if (Platform.OS !== 'web') return <Button title="Open" icon="open-outline" onPress={() => Linking.openURL(url)} />;
  return (
    <View style={{ height, borderRadius: 18, overflow: 'hidden', backgroundColor: '#FFF', borderWidth: 1, borderColor: colors.line }}>
      {React.createElement('iframe', { ref: frameRef, src: url, title, sandbox: SANDBOX, allow: 'fullscreen', style: { width: '100%', height: '100%', border: 0, background: '#FFF' } })}
    </View>
  );
}

/** A full-screen look at a finished page (the child's own, or the teacher's marked copy). */
function ViewSheet({ url, title, onClose }: { url: string | null; title: string; onClose: () => void }) {
  const { height } = useWindowDimensions();
  if (!url) return null;
  return (
    <Modal animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 12, gap: 10 }}>
        <Row gap={10}>
          <T v="h3" style={{ flex: 1 }} numberOfLines={1}>{title}</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={22} color={colors.ink} /></Pressable>
        </Row>
        <Frame url={url} height={height - 90} title={title} />
      </View>
    </Modal>
  );
}

function Thumb({ a, i, size = 52 }: { a: Activity; i: number; size?: number }) {
  if (a.thumbnail_url) return <Image source={{ uri: a.thumbnail_url }} style={{ width: size, height: size, borderRadius: 16, backgroundColor: '#EEF3F5' }} />;
  const g = GRADS[i % GRADS.length];
  return <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="color-palette" size={size * 0.46} color="#FFF" /></LinearGradient>;
}

function BackRow({ title, sub, to }: { title: string; sub?: string | null; to: string }) {
  const { isPhone } = useLayout();
  return (
    <Row gap={10} style={{ marginBottom: 6 }}>
      {/* Phones already show the app's back button above. */}
      {isPhone ? null : <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace(to as any))}
        style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.ink} /></Pressable>}
      <View style={{ flex: 1 }}>
        {sub ? <T v="small" numberOfLines={1}>{sub}</T> : null}
        <T v="h2" numberOfLines={2} style={{ fontFamily: scriptFont(title) }}>{title}</T>
      </View>
    </Row>
  );
}

/* ---------- Students: my activities ---------- */
export function ActivitiesScreen() {
  const base = useBase();
  const { data, loading, reload } = useApi<Activity[]>('/activities');
  const list = data ?? [];
  const groups = [...new Set(list.map((a) => a.subject || 'More activities'))];
  const todo = list.filter((a) => !a.mine || a.mine.status === 'redo').length;
  return (
    <Screen>
      <BackRow title="Activities" sub={list.length ? `${todo} to do · ${list.length} in all` : null} to={`${base}/classroom`} />
      {loading && !data ? <Loading /> : !list.length ? <Empty text="No activities for your class yet." /> : groups.map((g) => (
        <View key={g} style={{ gap: 10, marginTop: 8 }}>
          <T style={{ fontFamily: fonts.semibold, fontSize: 16 }}>{g}</T>
          <Grid cols={{ phone: 1, tablet: 2, desktop: 3 }} gap={10}>
            {list.filter((a) => (a.subject || 'More activities') === g).map((a) => {
              const m = a.mine;
              return (
                <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={a.title} onPress={() => router.push(`${base}/activities/${a.id}` as any)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: '#FFF', opacity: pressed ? 0.9 : 1 })}>
                  <Thumb a={a} i={a.id} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <T numberOfLines={2} style={{ fontFamily: fonts.semibold, fontSize: 15 }}>{a.title}</T>
                    <Row gap={6} style={{ flexWrap: 'wrap' }}>
                      {m ? <StatusChip status={m.status} /> : <View style={{ backgroundColor: colors.lav[0], borderRadius: 14, paddingHorizontal: 10, height: 26, justifyContent: 'center' }}><T style={{ color: colors.lav[1], fontFamily: fonts.semibold, fontSize: 12 }}>To do</T></View>}
                      {m && marksText(m) ? <T style={{ fontFamily: fonts.semibold, color: colors.violet }}>{marksText(m)}</T> : null}
                    </Row>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              );
            })}
          </Grid>
        </View>
      ))}
    </Screen>
  );
}

/** Teacher's feedback on a hand-in: marks, comment, voice note, marked copy. */
function Feedback({ s, onSee, older }: { s: Submission; onSee: (url: string) => void; older?: boolean }) {
  const redo = s.status === 'redo' && !older;
  return (
    <View style={{ borderRadius: 20, padding: 14, gap: 8, backgroundColor: redo ? '#FFF1F6' : '#ECFBF3', borderWidth: 1, borderColor: redo ? '#F9C5D8' : '#BDEBD2' }}>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Ionicons name={redo ? 'refresh-circle' : 'checkmark-circle'} size={22} color={redo ? colors.pink[1] : colors.mint[1]} />
        <View style={{ flex: 1 }}>
          <T style={{ fontFamily: fonts.semibold }}>{redo ? 'Your teacher asks you to do it again' : s.status === 'redo' ? 'Your teacher asked you to do it again' : 'Your teacher checked it'}</T>
          <T v="small">For your work of {when(s.at)}</T>
        </View>
        {marksText(s) ? <T style={{ fontFamily: fonts.semibold, fontSize: 20, color: colors.violet }}>{marksText(s)}</T> : null}
      </Row>
      {s.comment ? <T style={{ fontStyle: 'italic' }}>“{s.comment}”</T> : null}
      {s.voice_url && Platform.OS === 'web' ? React.createElement('audio', { controls: true, src: s.voice_url, style: { width: '100%' } }) : null}
      {s.has_review_copy && s.view_url ? <Button title="See your teacher's marks" icon="eye-outline" kind="ghost" style={{ alignSelf: 'flex-start', height: 40 }} onPress={() => onSee(s.view_url!)} /> : null}
    </View>
  );
}

export function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const base = useBase();
  const d = useApi<Detail>(id ? `/activities/${id}` : null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [seeing, setSeeing] = useState<string | null>(null);
  const { height } = useWindowDimensions();
  const a = d.data;
  // Keep the first link so a refresh after sending does not reload the page and wipe what the child did.
  const pageUrl = useRef<string | null>(null);
  if (a?.html_url && !pageUrl.current) pageUrl.current = a.html_url;
  if (d.loading && !a) return <Screen><Loading /></Screen>;
  if (!a) return <Screen><BackRow title="Activity" to={`${base}/activities`} /><Empty text={d.error ?? 'This activity is not available.'} /></Screen>;
  const checked = a.mine.find((s) => s.status !== 'submitted');
  const latest = a.mine[0];

  const sendPage = async () => {
    setBusy('send');
    try {
      const r = await askFrame(frame.current, 'snapshot', 'snapshot');
      if (!(await confirmBox('Send this activity to your teacher?', { yes: 'Send' }))) return;
      await api.post(`/activities/${a.id}/submit`, { html: r.html });
      say('Sent to your teacher ✓');
      d.reload();
    } catch (e) { say(friendly(e, 'Could not send it.'), 'error'); } finally { setBusy(null); }
  };
  const upload = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    const f = r.canceled ? null : (r.assets?.[0] as Picked | undefined);
    if (!f) return;
    if ((f.size ?? 0) > 15 * 1024 * 1024) return say('The file is too big (15 MB at most).', 'error');
    setBusy('upload');
    try {
      const fd = new FormData(); appendFile(fd, 'file', f);
      await api.post(`/activities/${a.id}/submit`, fd);
      say('Your work is sent to your teacher ✓');
      d.reload();
    } catch (e) { say(friendly(e, 'Could not send the file.'), 'error'); } finally { setBusy(null); }
  };
  const print = () => (a.html_url ? askFrame(frame.current, 'print').catch((e) => say(e.message, 'error')) : a.pdf_url ? Linking.openURL(a.pdf_url) : null);

  return (
    <Screen>
      <BackRow title={a.title} sub={a.subject} to={`${base}/activities`} />
      {a.description ? <T v="small" style={{ marginBottom: 6 }}>{a.description}</T> : null}
      <View style={{ gap: 8 }}>
        {latest?.status === 'submitted' ? (
          <Row gap={8} style={{ padding: 12, borderRadius: 16, backgroundColor: colors.butter[0] }}>
            <Ionicons name="time-outline" size={18} color={colors.butter[1]} />
            <T style={{ flex: 1, color: colors.butter[1], fontFamily: fonts.semibold }}>Sent {when(latest.at)} — waiting for your teacher</T>
          </Row>
        ) : null}
        {checked ? <Feedback s={checked} onSee={setSeeing} older={checked !== latest} /> : null}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
        {a.html_url && a.can_submit ? <Button title="Send to teacher" icon="paper-plane" loading={busy === 'send'} disabled={!!busy} onPress={sendPage} style={{ height: 44 }} /> : null}
        {a.can_submit ? <Button title="Upload my work" icon="camera-outline" kind="ghost" loading={busy === 'upload'} disabled={!!busy} onPress={upload} style={{ height: 44 }} /> : null}
        {a.pdf_url ? <Button title="Download PDF" icon="download-outline" kind="ghost" onPress={() => Linking.openURL(a.pdf_url!)} style={{ height: 44 }} /> : null}
        {a.html_url ? <Button title={a.pdf_url ? 'Print page' : 'Print / Save PDF'} icon="print-outline" kind="ghost" onPress={print} style={{ height: 44 }} /> : null}
      </View>
      {a.html_url ? <T v="small" style={{ marginBottom: 8 }}>Tap ✏️ at the bottom of the page to draw, write and colour. Tap ✋ to use the page again. Did it on paper? Take a photo and tap “Upload my work”.</T> : null}

      {a.html_url ? <Frame url={pageUrl.current ?? a.html_url} frameRef={frame} height={Math.max(480, height - 180)} title={a.title} />
        : a.pdf_url ? <View style={{ height: Math.max(480, height - 200), borderRadius: 18, overflow: 'hidden' }}><PdfViewer itemId={0} url={a.pdf_url} title={a.title} /></View> : null}

      {a.mine.length ? (
        <Panel title="What I sent" style={{ marginTop: 14 }}>
          {a.mine.map((s) => (
            <Pressable key={s.id} accessibilityRole="button" disabled={!s.view_url && !s.file_url} onPress={() => (s.view_url ? setSeeing(s.view_url) : s.file_url ? Linking.openURL(s.file_url) : null)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
              <Ionicons name={s.source === 'online' ? 'color-palette-outline' : s.mime?.startsWith('image/') ? 'image-outline' : 'document-outline'} size={20} color={colors.teal} />
              <View style={{ flex: 1 }}><T numberOfLines={1}>{s.source === 'online' ? 'Done in the app' : s.file_name || 'Photo of my work'}</T><T v="small">{when(s.at)}</T></View>
              {marksText(s) ? <T style={{ fontFamily: fonts.semibold, color: colors.violet }}>{marksText(s)}</T> : null}
              <StatusChip status={s.status} />
            </Pressable>
          ))}
        </Panel>
      ) : null}
      <ViewSheet url={seeing} title={a.title} onClose={() => setSeeing(null)} />
    </Screen>
  );
}

/* ---------- Voice note (teacher) ---------- */
function VoiceNote({ existing, onChange }: { existing: string | null; onChange: (v: { blob: Blob | null; remove: boolean }) => void }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const [removed, setRemoved] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [rec]);
  if (Platform.OS !== 'web') return null;
  const can = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported?.(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const b = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
        setBlob(b); setUrl(URL.createObjectURL(b)); setRec(null); onChange({ blob: b, remove: false });
      };
      r.start(); setSecs(0); setRec(r);
    } catch { say('Allow the microphone to record a voice note.', 'error'); }
  };
  const clear = () => { setBlob(null); setUrl(null); setRemoved(true); onChange({ blob: null, remove: true }); };
  const mm = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const playing = url ?? (!removed ? existing : null);
  return (
    <View style={{ gap: 8 }}>
      <T style={{ fontFamily: fonts.semibold }}>Voice note</T>
      {!can ? <T v="small">This browser cannot record. Use Chrome or Safari.</T> : rec ? (
        <Button title={`Stop recording · ${mm}`} icon="stop-circle" kind="danger" onPress={() => rec.stop()} style={{ height: 44 }} />
      ) : (
        <Button title={playing ? 'Record again' : 'Record a voice note'} icon="mic" kind="ghost" onPress={start} style={{ height: 44 }} />
      )}
      {playing ? (
        <Row gap={8}>
          <View style={{ flex: 1 }}>{React.createElement('audio', { controls: true, src: playing, style: { width: '100%' } })}</View>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete voice note" onPress={clear} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#FDECEC', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={18} color={colors.red} /></Pressable>
        </Row>
      ) : null}
      {blob ? <T v="small">New voice note ready ({mm}).</T> : null}
    </View>
  );
}

/* ---------- Teachers: checking ---------- */
type OpenSub = Submission & { kind: 'html' | 'image' | 'pdf'; review_url: string | null; work_file_url: string; history: { id: number; status: Status; at: string; marks_obtained: number | null; marks_out_of: number | null }[] };

function ReviewSheet({ apiBase, id, onClose }: { apiBase: string; id: number | null; onClose: (changed: boolean) => void }) {
  const d = useApi<OpenSub>(id ? `${apiBase}/${id}/open` : null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const { width, height } = useWindowDimensions();
  const [marks, setMarks] = useState('');
  const [outOf, setOutOf] = useState('10');
  const [comment, setComment] = useState('');
  const [redo, setRedo] = useState<'ok' | 'redo'>('ok');
  const [voice, setVoice] = useState<{ blob: Blob | null; remove: boolean }>({ blob: null, remove: false });
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<number | null>(null);
  const s = d.data;
  if (s && loaded !== s.id) {
    setLoaded(s.id);
    setMarks(s.marks_obtained != null ? String(+s.marks_obtained) : ''); setOutOf(s.marks_out_of != null ? String(+s.marks_out_of) : '10');
    setComment(s.comment ?? ''); setRedo(s.status === 'redo' ? 'redo' : 'ok'); setVoice({ blob: null, remove: false });
  }
  if (!id) return null;
  const wide = width >= 900;
  const save = async () => {
    if (!s) return;
    setBusy(true);
    try {
      const fd = new FormData();
      if (marks.trim() !== '') fd.append('marks_obtained', marks.trim());
      if (outOf.trim() !== '') fd.append('marks_out_of', outOf.trim());
      fd.append('comment', comment.trim());
      fd.append('redo', redo === 'redo' ? '1' : '0');
      if (s.kind !== 'pdf' && s.review_url) {
        const r = await askFrame(frame.current, 'snapshot', 'snapshot');
        if (r.marks > 0) fd.append('html', r.html); // only when the teacher marked the page
      }
      if (voice.blob) fd.append('voice', voice.blob, `voice.${/mp4/.test(voice.blob.type) ? 'm4a' : /ogg/.test(voice.blob.type) ? 'ogg' : 'webm'}`);
      else if (voice.remove) fd.append('remove_voice', '1');
      await api.post(`${apiBase}/${s.id}/review`, fd);
      say(redo === 'redo' ? 'Sent back to do again.' : 'Checked ✓');
      onClose(true);
    } catch (e) { say(friendly(e, 'Could not save.'), 'error'); } finally { setBusy(false); }
  };
  const work = !s ? <Loading /> : s.kind === 'pdf'
    ? <View style={{ height: wide ? height - 110 : height * 0.6, borderRadius: 18, overflow: 'hidden' }}><PdfViewer itemId={0} url={s.work_file_url} title={s.activity ?? 'Work'} /></View>
    : <Frame url={s.review_url!} frameRef={frame} height={wide ? height - 110 : Math.round(height * 0.62)} title={s.activity ?? 'Work'} />;
  const panel = s ? (
    <View style={{ gap: 12 }}>
      {s.kind !== 'pdf' ? <T v="small">Tap ✏️ on the page to mark it with the red pen (✓, circles, corrections). Your marks are saved with the review.</T> : <T v="small">A PDF of the paper. Give marks, a comment or a voice note.</T>}
      <Row gap={10}>
        <View style={{ flex: 1 }}><Input label="Marks" value={marks} onChangeText={setMarks} keyboardType="numeric" placeholder="e.g. 8" /></View>
        <View style={{ flex: 1 }}><Input label="Out of" value={outOf} onChangeText={setOutOf} keyboardType="numeric" /></View>
      </Row>
      <View style={{ gap: 6 }}>
        <T style={{ fontFamily: fonts.semibold }}>Comment</T>
        <TextInput value={comment} onChangeText={setComment} multiline placeholder="Well done! Colour the dome too…" placeholderTextColor={colors.muted}
          style={{ minHeight: 90, borderRadius: 16, borderWidth: 1.5, borderColor: colors.line, backgroundColor: '#FFF', padding: 12, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, textAlignVertical: 'top' }} />
      </View>
      <VoiceNote existing={s.voice_url} onChange={setVoice} />
      <ChoiceChips value={redo} onChange={setRedo} options={[{ key: 'ok', label: 'Checked' }, { key: 'redo', label: 'Ask to redo' }]} />
      <Button title={redo === 'redo' ? 'Send back to redo' : 'Save check'} icon="checkmark" loading={busy} onPress={save} />
      {s.history.length > 1 ? <T v="small">Earlier: {s.history.slice(1).map((h) => `${when(h.at)}${marksText(h) ? ` (${marksText(h)})` : ''}`).join(' · ')}</T> : null}
    </View>
  ) : null;
  return (
    <Modal animationType="slide" onRequestClose={() => onClose(false)}>
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Row gap={10} style={{ padding: 12 }}>
          <View style={{ flex: 1 }}>
            <T v="h3" numberOfLines={1}>{s?.student ?? 'Student'}</T>
            <T v="small" numberOfLines={1}>{[s?.activity, s ? `sent ${when(s.at)}` : null].filter(Boolean).join(' · ')}</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => onClose(false)} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={22} color={colors.ink} /></Pressable>
        </Row>
        {wide ? (
          <View style={{ flex: 1, flexDirection: 'row', gap: 12, paddingHorizontal: 12, paddingBottom: 12 }}>
            <View style={{ flex: 1 }}>{work}</View>
            <ScrollView style={{ width: 360, flexGrow: 0 }} contentContainerStyle={{ backgroundColor: '#FFF', borderRadius: 20, padding: 14 }}>{panel}</ScrollView>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
            {work}
            <View style={{ backgroundColor: '#FFF', borderRadius: 20, padding: 14 }}>{panel}</View>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

/** Children's activity work to check (super admin: everyone; teachers and admins: their own students and classes). */
export function ActivityChecking({ superUser = false, onChanged }: { superUser?: boolean; onChanged?: () => void }) {
  const apiBase = superUser ? '/super/activity-submissions' : '/activity-submissions';
  const [f, setF] = useState<'submitted' | 'reviewed' | 'all'>('submitted');
  const { data, loading, reload } = useApi<Submission[]>(`${apiBase}?status=${f}`);
  const [open, setOpen] = useState<number | null>(null);
  const list = data ?? [];
  return (
    <View style={{ gap: 10 }}>
      <Chips value={f} onChange={setF} options={[{ key: 'submitted', label: 'To check' }, { key: 'reviewed', label: 'Checked' }, { key: 'all', label: 'All' }]} />
      {loading && !data ? <Loading /> : !list.length ? <Empty text={f === 'submitted' ? 'Nothing to check. 🎉' : 'Nothing here yet.'} /> : (
        <Grid cols={{ phone: 1, tablet: 2, desktop: 3 }} gap={10}>
          {list.map((s) => (
            <Pressable key={s.id} accessibilityRole="button" accessibilityLabel={`Check ${s.activity} by ${s.student}`} onPress={() => setOpen(s.id)}
              style={({ pressed }) => ({ padding: 14, borderRadius: 20, backgroundColor: '#FFF', gap: 6, opacity: pressed ? 0.9 : 1 })}>
              <Row gap={10}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.lav[0], alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold, color: colors.lav[1] }}>{(s.student ?? '?')[0]}</T></View>
                <View style={{ flex: 1 }}>
                  <T numberOfLines={1} style={{ fontFamily: fonts.semibold }}>{s.student}</T>
                  <T v="small" numberOfLines={1}>{[s.class, s.admission_no].filter(Boolean).join(' · ')}</T>
                </View>
                {marksText(s) ? <T style={{ fontFamily: fonts.semibold, color: colors.violet }}>{marksText(s)}</T> : null}
              </Row>
              <T numberOfLines={2}>{s.activity}</T>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>
                <StatusChip status={s.status} />
                <Ionicons name={s.source === 'online' ? 'color-palette-outline' : 'camera-outline'} size={16} color={colors.muted} />
                <T v="small">{s.source === 'online' ? 'Done in the app' : 'Photo / file'} · {when(s.at)}</T>
              </Row>
            </Pressable>
          ))}
        </Grid>
      )}
      <ReviewSheet apiBase={apiBase} id={open} onClose={(changed) => { setOpen(null); if (changed) { reload(); onChanged?.(); } }} />
    </View>
  );
}

export function ActivityCheckingScreen() {
  const base = useBase();
  return (
    <Screen>
      <BackRow title="Activities to check" to={base} />
      <ActivityChecking superUser={base === '/super'} />
    </Screen>
  );
}

/* ---------- Which classes (games, study tools, activities) ---------- */
type CourseLite = { id: number; title: string; folder?: string | null; status?: string };
export function ClassPicker({ value, onChange }: { value: number[]; onChange: (ids: number[]) => void }) {
  const { data } = useApi<CourseLite[]>('/super/courses');
  const [mode, setMode] = useState<'all' | 'some'>(value.length ? 'some' : 'all');
  useEffect(() => { if (value.length) setMode('some'); }, [value.length]);
  const courses = (data ?? []).filter((c) => c.status !== 'rejected');
  const folders = [...new Set(courses.map((c) => c.folder || ''))].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)));
  const toggle = (id: number) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <View style={{ gap: 10 }}>
      <ChoiceChips value={mode} onChange={(m) => { setMode(m); if (m === 'all') onChange([]); }} options={[{ key: 'all', label: 'Every class' }, { key: 'some', label: 'Chosen classes' }]} />
      {mode === 'all' ? <T v="small">Every student sees it.</T> : (
        <View style={{ gap: 10 }}>
          <T v="small">{value.length ? `${value.length} class${value.length > 1 ? 'es' : ''} chosen. Only students of these classes see it.` : 'Tick the classes that should see it.'}</T>
          {folders.map((fo) => (
            <View key={fo || '-'} style={{ gap: 6 }}>
              {folders.length > 1 ? <Row gap={6}><Ionicons name={fo ? 'folder' : 'albums-outline'} size={15} color={colors.violet} /><T style={{ fontFamily: fonts.semibold, fontSize: 13 }}>{fo || 'Not in a folder'}</T></Row> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {courses.filter((c) => (c.folder || '') === fo).map((c) => {
                  const on = value.includes(c.id);
                  return (
                    <Pressable key={c.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => toggle(c.id)}
                      style={{ minHeight: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1.5, borderColor: on ? colors.violet : colors.line, backgroundColor: on ? '#F1EDFF' : '#FFF', flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
                      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={16} color={on ? colors.violet : colors.muted} />
                      <T style={{ fontSize: 13, fontFamily: fonts.medium, flexShrink: 1 }} numberOfLines={1}>{c.title}</T>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/* ---------- Super admin: add / edit an activity ---------- */
export function ActivityEditorScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id && id !== 'new';
  const existing = useApi<Activity & { html_url: string | null; pdf_url: string | null }>(editing ? `/super/activities/${id}` : null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [classes, setClasses] = useState<number[]>([]);
  const [status, setStatus] = useState<'live' | 'draft'>('live');
  const [html, setHtml] = useState<Picked | null>(null);
  const [pdf, setPdf] = useState<Picked | null>(null);
  const [thumb, setThumb] = useState<Picked | null>(null);
  const [drop, setDrop] = useState({ html: false, pdf: false, thumb: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const e = existing.data;
  if (e && loaded !== e.id) {
    setLoaded(e.id); setTitle(e.title); setSubject(e.subject ?? ''); setDescription(e.description ?? ''); setClasses(e.course_ids ?? []); setStatus(e.status ?? 'live');
  }
  const pick = async (types: string[], max: number, re: RegExp, msg: string) => {
    const r = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true });
    const a = r.canceled ? null : (r.assets?.[0] as Picked | undefined);
    if (!a) return null;
    if (!re.test(a.name ?? '')) { setErr(msg); return null; }
    if ((a.size ?? 0) > max * 1024 * 1024) { setErr(`The file is bigger than ${max} MB.`); return null; }
    setErr(null);
    if (!title) setTitle((a.name ?? '').replace(/\.[a-z]+$/i, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
    return a;
  };
  const hasHtml = !!html || (!!e?.has_html && !drop.html);
  const hasPdf = !!pdf || (!!e?.has_pdf && !drop.pdf);
  const save = async () => {
    setErr(null);
    if (title.trim().length < 2) return setErr('Give the activity a name.');
    if (!hasHtml && !hasPdf) return setErr('Add the activity as an HTML file, a PDF, or both.');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('title', title.trim()); fd.append('subject', subject.trim()); fd.append('description', description.trim());
      fd.append('status', status); fd.append('course_ids', classes.join(','));
      if (html) appendFile(fd, 'html', html); else if (drop.html) fd.append('remove_html', '1');
      if (pdf) appendFile(fd, 'pdf', pdf); else if (drop.pdf) fd.append('remove_pdf', '1');
      if (thumb) appendFile(fd, 'thumbnail', thumb); else if (drop.thumb) fd.append('remove_thumbnail', '1');
      await api.post(editing ? `/super/activities/${id}` : '/super/activities', fd);
      say(editing ? 'Activity saved.' : 'Activity added.');
      router.replace('/super/content?tab=activities' as any);
    } catch (x) { setErr(friendly(x, 'Could not save the activity.')); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!(await confirmBox(`Delete “${title}”? Students will no longer see it. Work already handed in is kept.`, { yes: 'Delete', danger: true }))) return;
    setBusy(true);
    try { await api.del(`/super/activities/${id}`); router.replace('/super/content?tab=activities' as any); } catch (x) { setErr(friendly(x, 'Could not delete.')); setBusy(false); }
  };
  const fileBox = (label: string, picked: Picked | null, has: boolean, icon: any, onPick: () => void, onDrop: () => void, hint: string) => (
    <View style={{ gap: 6 }}>
      <Pressable accessibilityRole="button" onPress={onPick} style={{ minHeight: 76, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: has ? colors.teal : colors.line, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 10 }}>
        <Ionicons name={has ? icon : 'cloud-upload-outline'} size={22} color={colors.teal} />
        <T style={{ color: colors.teal, fontFamily: fonts.semibold, textAlign: 'center' }}>{picked ? picked.name : has ? `${label} added · tap to replace` : `Choose ${label}`}</T>
        <T v="small" style={{ textAlign: 'center' }}>{hint}</T>
      </Pressable>
      {has ? <Button title={`Remove ${label}`} kind="ghost" style={{ alignSelf: 'flex-start', height: 36 }} onPress={onDrop} /> : null}
    </View>
  );
  const thumbUri = thumb?.uri ?? (!drop.thumb ? e?.thumbnail_url : null);
  return (
    <Screen overlay={<BottomActions>
      {editing ? <Pressable accessibilityRole="button" disabled={busy} onPress={remove} style={{ height: 56, paddingHorizontal: 22, borderRadius: 28, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: '#F3B7BD', justifyContent: 'center' }}><T style={{ color: colors.red, fontFamily: fonts.semibold }}>Delete</T></Pressable> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={save} style={{ flex: 1, height: 56, borderRadius: 28, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
        <T style={{ color: '#FFF', fontFamily: fonts.semibold }}>{busy ? 'Saving…' : editing ? 'Save changes' : status === 'live' ? 'Add & publish' : 'Add as draft'}</T>
      </Pressable>
    </BottomActions>}>
      <BackRow title={editing ? 'Edit activity' : 'New activity'} to="/super/content?tab=activities" />
      {editing && existing.loading && !e ? <Loading /> : null}
      <Panel title="Activity file">
        <T v="small">HTML: children do it in the app — they can draw, write and colour on it with the Noon pen, then send it to their teacher. PDF: a printable copy to do on paper. Add one or both.</T>
        {fileBox('HTML file', html, hasHtml, 'globe-outline', async () => { const a = await pick(['text/html', '.html', '.htm'], 20, /\.html?$/i, 'Choose the activity\'s .html file.'); if (a) { setHtml(a); setDrop((d) => ({ ...d, html: false })); } }, () => { setHtml(null); setDrop((d) => ({ ...d, html: true })); }, 'One .html file, up to 20 MB')}
        {fileBox('PDF', pdf, hasPdf, 'document-text-outline', async () => { const a = await pick(['application/pdf'], 50, /\.pdf$/i, 'Choose a PDF file.'); if (a) { setPdf(a); setDrop((d) => ({ ...d, pdf: false })); } }, () => { setPdf(null); setDrop((d) => ({ ...d, pdf: true })); }, 'To print · up to 50 MB · optional when there is an HTML file')}
        {editing && e?.html_url && !html && !drop.html ? <Button title="Try the activity" icon="play" kind="ghost" style={{ alignSelf: 'flex-start' }} onPress={() => setPreview(e.html_url)} /> : null}
      </Panel>
      <Panel title="Details">
        <Input label="Activity name" value={title} onChangeText={setTitle} placeholder="e.g. Colour the Kaaba" />
        <Input label="Subject (optional)" value={subject} onChangeText={setSubject} placeholder="e.g. Fiqh" />
        <Input label="What to do (optional)" value={description} onChangeText={setDescription} placeholder="Colour the picture and write the names" multiline />
        <Row gap={14}>
          {thumbUri ? <Image source={{ uri: thumbUri }} style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: '#EEF3F5' }} />
            : <View style={{ width: 72, height: 72, borderRadius: 16, backgroundColor: '#EEF3F5', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="image-outline" size={24} color={colors.muted} /></View>}
          <View style={{ flex: 1, gap: 6 }}>
            <ImageHint kind="square" />
            <Row gap={8}>
              <Button title={thumbUri ? 'Change picture' : 'Add picture'} kind="ghost" icon="image-outline" style={{ height: 40 }} onPress={async () => { const a = await pick(['image/png', 'image/jpeg', 'image/webp'], 3, /\.(png|jpe?g|webp)$/i, 'Choose a JPG, PNG or WEBP picture.'); if (a) { setThumb(a); setDrop((d) => ({ ...d, thumb: false })); } }} />
              {thumbUri ? <Button title="Remove" kind="ghost" style={{ height: 40 }} onPress={() => { setThumb(null); setDrop((d) => ({ ...d, thumb: true })); }} /> : null}
            </Row>
          </View>
        </Row>
      </Panel>
      <Panel title="Which classes get it"><ClassPicker value={classes} onChange={setClasses} /></Panel>
      <Panel title="Status" style={{ marginBottom: 100 }}>
        <ChoiceChips value={status} onChange={setStatus} options={[{ key: 'live', label: 'Live · students see it' }, { key: 'draft', label: 'Draft · only you' }]} />
        {err ? <T style={{ color: colors.red }}>{err}</T> : null}
      </Panel>
      <ViewSheet url={preview} title={title} onClose={() => setPreview(null)} />
    </Screen>
  );
}
