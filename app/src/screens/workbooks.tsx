import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Empty, Loading, Row, T } from '@/components/ui';
import { Panel, MiniStat } from '@/components/kit2';
import { useApi } from '@/lib/useApi';
import { useManage } from '@/lib/manage';
import { colors, fonts } from '@/theme/tokens';
import { ContentViewerHost, openWorkbookReview } from './courseBuilder';

export type WorkbookRow = {
  id: number; title: string; course?: string | null; lesson?: string | null; status: 'submitted' | 'reviewed' | 'redo'; answers: number;
  marks_obtained: number | null; marks_out_of: number | null; percent: number | null; ticks: number; stars: number; marks: Record<string, number>;
  comment?: string | null; submitted_at: string; reviewed_at?: string | null; attempts?: number;
  history?: { at: string; percent: number }[]; item_id?: number | null; student?: string; admission_no?: string | null;
};
type Results = { summary: { workbooks: number; reviewed: number; redo: number; waiting: number; average: number | null; stars: number; ticks: number }; items: WorkbookRow[] };

const STATUS = {
  submitted: { label: 'Waiting for teacher', tint: colors.butter[0], ink: colors.butter[1] },
  reviewed: { label: 'Reviewed', tint: colors.mint[0], ink: colors.mint[1] },
  redo: { label: 'Do it again', tint: colors.pink[0], ink: colors.pink[1] },
} as const;

export function StatusChip({ status }: { status: WorkbookRow['status'] }) {
  const s = STATUS[status];
  return <View style={{ backgroundColor: s.tint, borderRadius: 14, paddingHorizontal: 10, height: 26, justifyContent: 'center' }}><T style={{ color: s.ink, fontFamily: fonts.semibold, fontSize: 12 }}>{s.label}</T></View>;
}

const MARK_ICON: Record<string, string> = { tick: '✓', star: '⭐', excellent: '🏆', super: '🌟', welldone: '👏' };
export const markLine = (m: Record<string, number>) => Object.entries(m).map(([k, n]) => `${MARK_ICON[k] ?? ''} ${n}`).join('   ');

/** Workbook results: marks per workbook and how they grow (student Performance, and the student's profile for staff). */
export function WorkbookResults({ url, title = 'Workbooks' }: { url: string; title?: string }) {
  const { data, loading } = useApi<Results>(url);
  if (loading && !data) return <Loading />;
  if (!data || !data.items.length) return <Panel title={title}><T v="small">No workbooks sent yet.</T></Panel>;
  const s = data.summary;
  return (
    <View style={{ gap: 12 }}>
      <Row gap={8}>
        <MiniStat value={s.average != null ? `${s.average}%` : '—'} label="Average" tint={colors.lav} />
        <MiniStat value={`${s.stars} ⭐`} label="Stars" tint={colors.butter} />
        <MiniStat value={`${s.reviewed}/${s.workbooks}`} label="Reviewed" tint={colors.mint} />
      </Row>
      <Panel title={title}>
        {data.items.map((w) => (
          <View key={w.id} style={{ gap: 4, paddingVertical: 4 }}>
            <Row gap={10}>
              <View style={{ flex: 1 }}><T style={{ fontFamily: fonts.semibold }} numberOfLines={2}>{w.title}</T><T v="small" numberOfLines={1}>{[w.course, w.lesson].filter(Boolean).join(' · ')}</T></View>
              {w.percent != null ? <T style={{ fontFamily: fonts.semibold, fontSize: 18, color: colors.violet }}>{w.marks_obtained}/{w.marks_out_of}</T> : <StatusChip status={w.status} />}
            </Row>
            {w.percent != null ? <Row gap={8}><StatusChip status={w.status} /><T v="small">{markLine(w.marks)}</T></Row> : null}
            {w.history && w.history.length > 1 ? <T v="small">Progress: {w.history.map((h) => `${h.percent}%`).join(' → ')}</T> : null}
            {w.comment ? <T v="small" style={{ fontStyle: 'italic' }}>“{w.comment}”</T> : null}
          </View>
        ))}
      </Panel>
    </View>
  );
}

/** Teacher: the workbooks students sent for this course, newest first; Review opens the review file. */
export function WorkbookReviewList({ courseId }: { courseId: number }) {
  const M = useManage();
  const { data, loading, reload } = useApi<WorkbookRow[]>(`${M.api}/courses/${courseId}/workbooks`);
  if (loading && !data) return <Loading />;
  if (!data?.length) return <Empty text="No workbooks sent yet. When a child presses Send to teacher it shows here." />;
  return (
    <View style={{ gap: 8 }}>
      <ContentViewerHost />
      {data.map((w) => (
        <Card key={w.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: colors.butter[0], alignItems: 'center', justifyContent: 'center' }}><Ionicons name="create-outline" size={20} color={colors.butter[1]} /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <T style={{ fontFamily: fonts.semibold }} numberOfLines={1}>{w.student}{w.admission_no ? ` · ${w.admission_no}` : ''}</T>
            <T v="small" numberOfLines={1}>{[w.title, `${w.answers} answers`, new Date(w.submitted_at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })].join(' · ')}</T>
            <Row gap={8}><StatusChip status={w.status} />{w.percent != null ? <T v="small">{w.marks_obtained}/{w.marks_out_of}</T> : null}</Row>
          </View>
          <Button title={w.status === 'submitted' ? 'Review' : 'Open'} kind="ghost" style={{ height: 40 }} onPress={() => openWorkbookReview(M.api, { id: w.id, student: w.student ?? '' }, reload)} />
        </Card>
      ))}
    </View>
  );
}

/** A student's workbook results for staff (student profile → Academic). */
export function StudentWorkbooks({ id }: { id: number }) {
  const M = useManage();
  return <WorkbookResults url={`${M.api}/students/${id}/workbooks`} title="Workbook results" />;
}
