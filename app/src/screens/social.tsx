import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Image, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Grid, Header, IconButton, Loading, Pill, Row, Screen, Segmented, T } from '@/components/ui';
import { DateInput } from '@/components/kit2';
import { Field } from './auth';
import { Chips, demoNote } from '@/components/kit';
import { api } from '@/lib/api';
import { say } from '@/lib/dialog';
import { useApi } from '@/lib/useApi';
import { useBase } from '@/lib/useBase';
import { useLayout } from '@/lib/useLayout';
import type { Conversation, LeaveRequest, LeaveSummary, Message } from '@/lib/types';
import { colors, fonts } from '@/theme/tokens';

/* ================= Chat (WhatsApp-style) ================= */

const roleTint: Record<string, readonly [string, string]> = { Teacher: colors.lav, Group: colors.mint, Admin: colors.sky, Parent: colors.pink };

export function ChatListScreen() {
  const base = useBase();
  const { device } = useLayout();
  const list = useApi<Conversation[]>('/conversations');
  const [filter, setFilter] = useState<'all' | 'unread' | 'group' | 'teacher' | 'office'>('all');
  const [tab, setTab] = useState<'chats' | 'status' | 'calls'>('chats');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  // Keep the list fresh (new messages, unread counts) without a loading flash.
  useEffect(() => {
    const t = setInterval(() => { api.get<Conversation[]>('/conversations').then((d) => list.setData(d)).catch(() => {}); }, 12000);
    return () => clearInterval(t);
  }, []);
  const opened = async (id: number) => {
    setPicking(false);
    list.setData(await api.get<Conversation[]>('/conversations').catch(() => list.data ?? []));
    if (device === 'phone') router.push(`${base}/chat/${id}` as any); else setOpenId(id);
  };
  const unreadChats = (list.data ?? []).filter((c) => c.unread > 0).length;
  const rows = (list.data ?? [])
    .filter((c) => filter === 'all' || (filter === 'unread' ? c.unread > 0 : filter === 'group' ? c.kind === 'group' : filter === 'office' ? c.kind === 'office' : c.role_label === 'Teacher'))
    .filter((c) => !q.trim() || `${c.title} ${c.last_message}`.toLowerCase().includes(q.trim().toLowerCase()));

  const listView = (
    <View style={{ flex: 1 }}>
      <Header title="Chats" back={false} right={(
        <Pressable accessibilityRole="button" accessibilityLabel="New chat" onPress={() => setPicking(!picking)}
          style={{ height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: picking ? colors.ink : colors.teal, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={picking ? 'close' : 'create-outline'} size={18} color="#FFF" />
          <T style={{ color: '#FFF', fontFamily: fonts.semibold }}>{picking ? 'Close' : 'New chat'}</T>
        </Pressable>
      )} />
      {picking ? <NewChatPicker onOpen={opened} /> : null}
      {tab === 'chats' ? (
        <>
          <View style={{ marginTop: 10, height: 48, borderRadius: 24, backgroundColor: '#FFF', borderWidth: 1.5, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput accessibilityLabel="Search chats" value={q} onChangeText={setQ} placeholder="Search chats, groups, teachers" placeholderTextColor={colors.faint}
              style={{ flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.ink }} />
          </View>
          <Chips value={filter} onChange={setFilter} options={[{ key: 'all', label: 'All' }, { key: 'unread', label: 'Unread' }, { key: 'group', label: 'Groups' }, { key: 'teacher', label: 'Teachers' }, { key: 'office', label: 'Office' }]} />
        </>
      ) : null}
      {tab !== 'chats' ? (
        <Card style={{ marginTop: 12, alignItems: 'center', gap: 8, paddingVertical: 30 }}>
          <Ionicons name={tab === 'status' ? 'aperture-outline' : 'call-outline'} size={34} color={colors.muted} />
          <T v="small">{tab === 'status' ? 'Class updates and notices from your institution show here.' : 'Your voice and video calls with teachers show here.'}</T>
        </Card>
      ) : null}
      {tab === 'chats' ? <Card style={{ marginTop: 4, padding: 0 }}>
        {list.loading ? <Loading /> : rows.map((c) => {
          const tint = roleTint[c.role_label] ?? colors.sky;
          return (
            <Pressable key={c.id} accessibilityRole="button" onPress={() => (device === 'phone' ? router.push(`${base}/chat/${c.id}` as any) : setOpenId(c.id))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: openId === c.id ? colors.bg : 'transparent' }}>
              {c.photo_url ? <Image source={{ uri: c.photo_url }} style={{ width: 50, height: 50, borderRadius: 25 }} /> : (
                <View style={{ width: 50, height: 50, borderRadius: 25, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center' }}>
                  <T style={{ fontFamily: fonts.semibold, color: tint[1] }}>{c.title.split(' ').map((w) => w[0]).slice(0, 2).join('')}</T>
                </View>
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Row gap={6}><T v="h3" numberOfLines={1} style={{ flexShrink: 1 }}>{c.title}</T><Pill text={c.role_label} tint={tint[0]} ink={tint[1]} /></Row>
                <T v="small" numberOfLines={1}>{c.last_message}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <T v="small" style={{ color: c.unread ? colors.green : colors.muted }}>{c.last_at}</T>
                {c.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}><T style={{ color: '#FFF', fontSize: 11, fontFamily: fonts.semibold }}>{c.unread}</T></View> : null}
              </View>
            </Pressable>
          );
        })}
        {!list.loading && !rows.length ? (
          <View style={{ padding: 20, alignItems: 'center', gap: 10 }}>
            <T v="small" style={{ textAlign: 'center' }}>{list.data?.length ? 'No chats found.' : 'No chats yet. Tap “New chat” to message your teacher, a student, the office or your class group.'}</T>
            {!list.data?.length && !picking ? <Button title="New chat" onPress={() => setPicking(true)} /> : null}
          </View>
        ) : null}
      </Card> : null}
    </View>
  );

  // Tablet/desktop: WhatsApp-web style split view
  if (device !== 'phone') {
    return (
      <Screen scroll={false} style={{ flex: 1, flexDirection: 'row', gap: 16, paddingTop: 12 }}>
        <View style={{ width: 360 }}>{listView}</View>
        <View style={{ flex: 1, borderRadius: 24, overflow: 'hidden', backgroundColor: '#E9EEF6' }}>
          {openId ? <ChatThread id={openId} embedded /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T v="small">Select a chat</T></View>}
        </View>
      </Screen>
    );
  }
  return (
    <Screen>{listView}</Screen>
  );
}

type Contact = { id: number; name: string; role: string; label: string; photo_url?: string | null };

/** Pick a person (teacher, student, office) or a class group to start chatting. */
function NewChatPicker({ onOpen }: { onOpen: (id: number) => void }) {
  const c = useApi<{ people: Contact[]; groups: { batch_id: number; name: string }[] }>('/chat/contacts');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const match = (s: string) => !q.trim() || s.toLowerCase().includes(q.trim().toLowerCase());
  const start = async (body: object) => {
    if (busy) return;
    setBusy(true);
    try { onOpen((await api.post<{ id: number }>('/conversations', body)).id); } catch { say('Could not open this chat. Please try again.', 'error'); } finally { setBusy(false); }
  };
  const groups = (c.data?.groups ?? []).filter((g) => match(g.name));
  const people = (c.data?.people ?? []).filter((p) => match(`${p.name} ${p.label}`));
  const row = (key: string, title: string, label: string, tint: readonly [string, string], photo: string | null | undefined, icon: any, onPress: () => void) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={`Chat with ${title}`} onPress={onPress} disabled={busy}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      {photo ? <Image source={{ uri: photo }} style={{ width: 42, height: 42, borderRadius: 21 }} /> : (
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center' }}>
          {icon ? <Ionicons name={icon} size={20} color={tint[1]} /> : <T style={{ fontFamily: fonts.semibold, color: tint[1] }}>{title.split(' ').map((w) => w[0]).slice(0, 2).join('')}</T>}
        </View>
      )}
      <T v="h3" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
      <Pill text={label} tint={tint[0]} ink={tint[1]} />
    </Pressable>
  );
  return (
    <Card style={{ marginBottom: 12, gap: 4 }}>
      <T v="label">START A NEW CHAT</T>
      <View style={{ marginTop: 6, height: 44, borderRadius: 22, backgroundColor: colors.bg, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
        <Ionicons name="search" size={16} color={colors.muted} />
        <TextInput accessibilityLabel="Search people" value={q} onChangeText={setQ} placeholder="Search name" placeholderTextColor={colors.faint}
          style={{ flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.ink }} />
      </View>
      {c.loading ? <Loading /> : null}
      {groups.map((g) => row(`g${g.batch_id}`, g.name, 'Class group', colors.mint, null, 'people', () => start({ batch_id: g.batch_id })))}
      {people.map((p) => row(`p${p.id}`, p.name, p.label, p.role === 'teacher' ? colors.lav : p.role === 'admin' ? colors.sky : colors.pink, p.photo_url, null, () => start({ user_id: p.id })))}
      {!c.loading && !groups.length && !people.length ? (
        <T v="small" style={{ paddingVertical: 10 }}>{q.trim() ? 'Nobody with that name.' : 'Nobody to chat with yet. Once you are in a class, your teachers and classmates’ group show here.'}</T>
      ) : null}
    </Card>
  );
}

export function ChatRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: '#E9EEF6' }}><ChatThread id={Number(id)} /></SafeAreaView>;
}

function ChatThread({ id, embedded = false }: { id: number; embedded?: boolean }) {
  const base = useBase();
  const msgs = useApi<Message[]>(`/conversations/${id}/messages`);
  const convs = useApi<Conversation[]>('/conversations');
  const conv = convs.data?.find((c) => c.id === Number(id));
  const tint = roleTint[conv?.role_label ?? ''] ?? colors.sky;
  const [text, setText] = useState('');
  const latest = useRef(msgs.data);
  latest.current = msgs.data;
  // New messages from the other side arrive every few seconds.
  useEffect(() => {
    const t = setInterval(async () => {
      const cur = latest.current;
      if (!cur) return;
      const after = cur.length ? cur[cur.length - 1].id : 0;
      const more = await api.get<Message[]>(`/conversations/${id}/messages?after=${after}`).catch(() => []);
      const now = latest.current ?? [];
      const fresh = more.filter((m) => !now.some((x) => x.id === m.id));
      if (fresh.length) msgs.setData([...now, ...fresh]);
    }, 4000);
    return () => clearInterval(t);
  }, [id]);
  const send = async (body: string) => {
    if (!body.trim()) return;
    setText('');
    try {
      const m = await api.post<Message>(`/conversations/${id}/messages`, { kind: 'text', body });
      const now = latest.current ?? [];
      if (!now.some((x) => x.id === m.id)) msgs.setData([...now, m]);
    } catch { setText(body); say('Could not send. Check your internet and try again.', 'error'); }
  };
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Row gap={8} style={{ backgroundColor: '#FFF', padding: 10 }}>
        {!embedded ? <IconButton name="chevron-back" label="Back" onPress={() => router.back()} size={40} /> : null}
        {conv?.photo_url ? <Image source={{ uri: conv.photo_url }} style={{ width: 42, height: 42, borderRadius: 21 }} /> : (
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: tint[0], alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontFamily: fonts.semibold, color: tint[1] }}>{(conv?.title ?? 'C').split(' ').map((w) => w[0]).slice(0, 2).join('')}</T>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <T v="h3" numberOfLines={1}>{conv?.title ?? 'Conversation'}</T>
          <T v="small" style={{ color: colors.green }}>{conv?.role_label ?? ''}</T>
        </View>
        <IconButton name="videocam-outline" label="Video call" size={40} color={colors.teal} onPress={() => router.push(`${base}/live/0` as any)} />
        <IconButton name="call-outline" label="Voice call" size={40} color={colors.teal} />
      </Row>
      <FlatList
        data={msgs.data ?? []}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ padding: 12, gap: 6 }}
        ListHeaderComponent={(
          <View style={{ alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <View style={{ backgroundColor: '#FFF', borderRadius: 12, paddingHorizontal: 12, height: 26, justifyContent: 'center' }}><T v="small" style={{ fontFamily: fonts.semibold }}>TODAY</T></View>
            <View style={{ backgroundColor: '#FFF4CC', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, maxWidth: 320 }}>
              <T v="small" style={{ textAlign: 'center', color: '#6A4D00' }}>Safe chat — only your institution's teachers, staff and parents can message you.</T>
            </View>
          </View>
        )}
        renderItem={({ item: m }) => (
          <View style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '78%', backgroundColor: m.mine ? '#DCEBFF' : '#FFF', borderRadius: 16, borderTopRightRadius: m.mine ? 4 : 16, borderTopLeftRadius: m.mine ? 16 : 4, paddingHorizontal: 10, paddingVertical: 6 }}>
            {m.kind === 'file' ? <Row><Ionicons name="document" size={22} color="#E5484D" /><T>{m.body}</T></Row> : <T>{m.body}</T>}
            <Row gap={3} style={{ alignSelf: 'flex-end' }}>
              <T v="small" style={{ fontSize: 10 }}>{m.created_at}</T>
              {m.mine ? <Ionicons name="checkmark-done" size={14} color={m.seen ? '#2E8BEA' : colors.faint} /> : null}
            </Row>
          </View>
        )}
      />
      <Row gap={6} style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
        {['JazakAllah khair', 'InshaAllah', 'Okay Ustad'].map((q) => (
          <Pressable key={q} onPress={() => send(q)} style={{ borderRadius: 16, borderWidth: 1.5, borderColor: '#C9D7F0', backgroundColor: '#FFF', paddingHorizontal: 12, height: 32, justifyContent: 'center' }}><T v="small" style={{ color: colors.teal }}>{q}</T></Pressable>
        ))}
      </Row>
      <Row gap={8} style={{ padding: 10 }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderRadius: 26, paddingHorizontal: 14, minHeight: 50 }}>
          <TextInput value={text} onChangeText={setText} placeholder="Message" placeholderTextColor={colors.faint} onSubmitEditing={() => send(text)} style={{ flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, paddingVertical: 10 }} />
          <Ionicons name="attach" size={22} color={colors.muted} />
        </View>
        <IconButton name={text ? 'send' : 'mic'} label={text ? 'Send' : 'Record voice note'} tint={colors.teal} color="#FFF" size={50} onPress={() => send(text)} />
      </Row>
    </KeyboardAvoidingView>
  );
}

/* ================= Leave request ================= */

const statusTint: Record<LeaveRequest['status'], readonly [string, string]> = { approved: colors.mint, rejected: ['#FBD9DC', '#B4232B'], pending: colors.butter };
const leaveTypes = ['Sick leave', 'Casual leave', 'Family function', 'Travel', 'Other'];

export function LeaveScreen() {
  const data = useApi<LeaveSummary>('/leave-requests');
  const [type, setType] = useState(leaveTypes[0]);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { await api.post('/leave-requests', { type, start_date: start, end_date: end || start, reason }); setReason(''); data.reload(); }
    finally { setBusy(false); }
  };
  const d = data.data;
  return (
    <Screen>
      <Header title="Leave request" />
      <Grid cols={{ phone: 1, tablet: 2, desktop: 2 }} gap={14}>
        <View style={{ gap: 12 }}>
          <Card style={{ gap: 10 }}>
            <T v="h2">Leave status</T>
            <Row gap={8}>
              {[['Total leave', d?.total, colors.lav], ['Used leave', d?.used, colors.butter], ['Remaining', d?.remaining, colors.mint]].map(([l, n, p]: any) => (
                <View key={l} style={{ flex: 1, height: 84, borderRadius: 20, backgroundColor: p[0], alignItems: 'center', justifyContent: 'center' }}>
                  <T style={{ fontFamily: fonts.semibold, fontSize: 28, color: p[1] }}>{n ?? '–'}</T><T v="small" style={{ color: p[1] }}>{l}</T>
                </View>
              ))}
            </Row>
          </Card>
          <Card tint="#F4F1FF" style={{ gap: 10 }}>
            <T v="h2">Apply for a leave</T>
            <T v="label">LEAVE TYPE</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {leaveTypes.map((t) => <Pressable key={t} onPress={() => setType(t)}><Pill text={t} tint={t === type ? colors.violet : '#FFF'} ink={t === type ? '#FFF' : colors.ink} /></Pressable>)}
            </Row>
            <Row gap={10}>
              <View style={{ flex: 1 }}><DateInput label="Start date" value={start} onChange={setStart} min={new Date().toISOString().slice(0, 10)} /></View>
              <View style={{ flex: 1 }}><DateInput label="End date" value={end} onChange={setEnd} min={start || new Date().toISOString().slice(0, 10)} /></View>
            </Row>
            <Field label="Reason" value={reason} onChangeText={setReason} multiline placeholder="Write the reason for leave" />
            <Button title="Submit request" kind="yellow" icon="paper-plane" loading={busy} disabled={!start} onPress={submit} />
          </Card>
        </View>
        <View style={{ gap: 8 }}>
          <T v="h2">Leave request history</T>
          {data.loading ? <Loading /> : (d?.requests ?? []).map((r) => {
            const p = statusTint[r.status];
            return (
              <Card key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: p[0], alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={r.status === 'approved' ? 'checkmark' : r.status === 'rejected' ? 'close' : 'time'} size={22} color={p[1]} />
                </View>
                <View style={{ flex: 1 }}><T v="h3">{r.type}</T><T v="small">{r.start_date} – {r.end_date}</T></View>
                <Pill text={r.status[0].toUpperCase() + r.status.slice(1)} tint={p[0]} ink={p[1]} />
              </Card>
            );
          })}
        </View>
      </Grid>
    </Screen>
  );
}

/* ================= Live class (meet) ================= */

export function LiveMeetScreen() {
  const [mic, setMic] = useState(false);
  const [cam, setCam] = useState(false);
  const [hand, setHand] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#0C2129' }}>
      <View style={{ flex: 1, padding: 16, gap: 12, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <Row>
          <IconButton name="chevron-down" label="Minimise" tint="#17363F" color="#FFF" onPress={() => router.back()} />
          <View style={{ flex: 1 }}><T v="h3" style={{ color: '#FFF' }}>Live class</T><T v="small" style={{ color: '#9FC0CA' }}>Noon Meet</T></View>
          <Pill text="● REC" tint="#D6336C" ink="#FFF" />
        </Row>
        <LinearGradient colors={['#1D4A57', '#2B2366']} style={{ flex: 1, borderRadius: 30, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 116, height: 116, borderRadius: 58, backgroundColor: colors.lav[0], alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: fonts.semibold, fontSize: 38, color: '#2A1A5E' }}>UA</T></View>
          <T v="small" style={{ color: '#CFE2E8', marginTop: 12 }}>The class video shows here when your teacher starts.</T>
        </LinearGradient>
        <Row style={{ justifyContent: 'center', gap: 12 }}>
          <IconButton name={mic ? 'mic' : 'mic-off'} label="Microphone" tint={mic ? '#FFF' : '#24505C'} color={mic ? colors.ink : '#FFF'} size={56} onPress={() => setMic(!mic)} />
          <IconButton name={cam ? 'videocam' : 'videocam-off'} label="Camera" tint={cam ? '#FFF' : '#24505C'} color={cam ? colors.ink : '#FFF'} size={56} onPress={() => setCam(!cam)} />
          <IconButton name="hand-left" label="Raise hand" tint={hand ? colors.yellow : '#24505C'} color={hand ? colors.ink : '#FFF'} size={56} onPress={() => setHand(!hand)} />
          <Button title="Leave" kind="danger" onPress={() => router.back()} />
        </Row>
      </View>
    </SafeAreaView>
  );
}

/* ================= Placeholder for screens not built yet ================= */

export function ComingSoon({ title }: { title: string }) {
  return (
    <Screen>
      <Header title={title} />
      <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 40 }}>
        <Ionicons name="construct-outline" size={40} color={colors.muted} />
        <T v="h3">Coming soon</T>
        <T v="small">This screen is designed in the canvas — build it next.</T>
      </Card>
    </Screen>
  );
}
