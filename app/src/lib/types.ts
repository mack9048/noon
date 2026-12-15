import type { ContentKind } from '@/theme/tokens';

export type Role = 'guest' | 'student' | 'parent' | 'teacher' | 'admin' | 'super';

export interface User {
  /** Profile picture (null: the app shows the first letter). */
  photo_url?: string | null;
  id: number;
  name: string;
  role: Role;
  tenant_id: number | null;
  tenant_name?: string | null;
  board_id?: number | null;
  class_id?: number | null;
  avatar_initial?: string;
  tenant_code?: string | null;
  tenant_logo_url?: string | null;
  /** Institution currency (INR, AED, SAR…) and phone country code (+91, +971…). */
  currency?: string; dial_code?: string; syllabus?: string | null;
  tenant_phone?: string | null;
  tenant_address?: string | null;
  email?: string | null;
  phone?: string | null;
  admission_no?: string | null;
  board_name?: string | null;
  class_label?: string | null;
  parent?: { name: string; phone: string | null } | null;
  joined?: string | null;
  /** Set while a super admin is signed in as this user ("Log in as"). */
  impersonated_by?: string;
}

export type SyllabusKey = 'general' | 'english';
export interface Board { id: number; code: string; name: string; full_name?: string | null; meta?: string; logo_url?: string | null; syllabi?: { key: SyllabusKey; label: string; classes: number }[] }
export interface SchoolClass { id: number; board_id: number; label: string; subjects_count: number; syllabus?: SyllabusKey }
export interface Subject { id: number; class_id: number; name: string; name_ar?: string; lessons_count: number; thumbnail_url?: string | null }
export interface Lesson {
  id: number; subject_id: number; position: number; title: string;
  video_url?: string | null; video_duration?: string | null;
  audio_url?: string | null; audio_duration?: string | null;
  note_pdf_url?: string | null;
}
export interface SubjectDetail extends Subject {
  textbook_pdf_url?: string | null;
  board_name?: string; class_label?: string;
  lessons: Lesson[];
}

export interface Course {
  id: number; title: string; category: string; level: string; cover: string;
  status: 'draft' | 'published'; teacher_name?: string; lessons_count: number;
  progress?: number; is_free?: boolean; enrolled?: boolean; next_live_at?: string | null;
  /** Course logo uploaded when the course is created (shown on the Classroom card). */
  logo_url?: string | null;
  /** live: regular live classes only (no lessons). */
  format?: 'recorded' | 'live'; live_summary?: string | null; live_now?: boolean; live_provider?: 'meet' | 'livekit';
  /** Picture on the course card. */
  thumbnail_url?: string | null;
  /** Free trial: first N lessons (recorded) or N days (live). */
  trial_lessons?: number; trial_days?: number;
  /** Madrasa Support courses: e.g. "SKSVB (AP) · General Madrasa Syllabus · Class 5". */
  madrasa_label?: string | null; class_id?: number | null;
}
export interface LiveClass { starts_at: string; ends_at: string; title?: string | null; state: 'live' | 'upcoming' }
export interface LiveInfo {
  timezone: string; summary: string | null; slots: { id: number; days: number[]; start_time: string; duration_min: number; title?: string | null }[];
  upcoming: LiveClass[]; attended: number; has_link: boolean; open_before_min: number;
  /** livekit = Noon Live inside the app; meet = Google Meet link. */
  provider?: 'meet' | 'livekit';
  /** The course's live classes as a list (a class may not have a date yet). */
  classes?: { id: number; title: string; notes: string | null; starts_at: string | null; duration_min: number; state: 'unscheduled' | 'upcoming' | 'live' | 'done' }[];
}
export interface CourseItem {
  id: number; course_id: number; kind: ContentKind; /** textbook | workbook | audio | materials | test | activities | recordings */ section?: string; folder?: string | null; title: string; meta?: string;
  url?: string | null; starts_at?: string | null; done?: boolean; body?: string | null; has_file?: boolean; lesson_id?: number | null; thumbnail_url?: string | null;
}
export interface CourseLessonRow {
  id: number; subject_id: number | null; title: string; description?: string | null; duration?: string | null; free_preview: boolean; resources?: boolean; items: CourseItem[];
  /** Tests the teacher linked to this lesson; done once the mark is entered. */
  tests?: { id: number; title: string; done: boolean }[];
  /** Past the free trial: the title shows but the lesson does not open. */
  locked?: boolean;
}
export interface CourseDetail extends Course {
  description?: string | null; items_count?: number;
  items: CourseItem[]; lessons?: CourseLessonRow[]; subjects?: { id: number; title: string; thumbnail_url?: string | null }[]; live?: LiveInfo;
  access?: { paid: boolean; trial_over: boolean; trial_lessons?: number; trial_days?: number; trial_ends_at?: string | null };
}

/** Built-in kinds are audio, chart, adkar and activity; the super admin can add any other kind (a short name like "writing-board"). */
export type ToolType = string;
export interface StudyTool {
  id: number; type: ToolType; title: string; author?: string | null; file_url?: string | null;
  is_new: boolean; status: 'draft' | 'live'; views?: number;
}

export interface LeaveRequest {
  id: number; type: string; start_date: string; end_date: string; reason?: string;
  status: 'pending' | 'approved' | 'rejected';
}
export interface LeaveSummary { total: number; used: number; remaining: number; requests: LeaveRequest[] }

export interface Conversation {
  id: number; title: string; kind: 'direct' | 'group' | 'office';
  role_label: string; last_message: string; last_at: string; unread: number; photo_url?: string | null;
}
export interface Message {
  id: number; conversation_id: number; mine: boolean; sender_name: string;
  kind: 'text' | 'voice' | 'file' | 'image'; body: string; created_at: string; seen?: boolean;
}

/* ---------- Learning spaces: a class subject or a Noon Course the student has ---------- */
export interface LearnSpace {
  key: string; // "subject-12" | "course-3"
  type: 'subject' | 'course'; id: number;
  title: string; title_ar?: string | null; subtitle: string; cover?: string | null;
}
export interface LearnMaterial { id: string; kind: 'live' | 'video' | 'audio' | 'pdf'; title: string; meta?: string | null; url?: string | null; item_id?: number }
export interface LearnAssessment {
  id: string; title: string; meta?: string | null; due_at?: string | null; max_marks?: number | null;
  status: 'upcoming' | 'awaiting' | 'marked' | 'open' | 'done'; marks?: number | null; item_id?: number;
}
export interface LearnResult { id: string; title: string; type: 'assessment' | 'exam'; marks: number; max_marks: number; percent: number; grade: string; remarks?: string | null; date: string }
export interface LearnDetail {
  space: LearnSpace;
  materials: LearnMaterial[];
  syllabus: { position: number; title: string; done: boolean }[];
  assessments: LearnAssessment[];
  exams: LearnAssessment[];
  results: LearnResult[];
  report: { student?: string | null; average: number | null; grade: string | null; count: number; exam_average: number | null; assessment_average: number | null };
}
