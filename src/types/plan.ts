export type TaskPriority = 'high' | 'medium' | 'low';

export type TaskCategory =
  | 'Work'
  | 'Personal'
  | 'Health'
  | 'Errands'
  | 'Finance'
  | 'Study'
  | 'Family'
  | 'Other';

export type DetectedLanguage = 'English' | 'Hindi' | 'Hinglish' | 'Unknown';

export type UnclearField = 'date' | 'time';

export const TASK_CATEGORIES: TaskCategory[] = [
  'Work',
  'Personal',
  'Health',
  'Errands',
  'Finance',
  'Study',
  'Family',
  'Other',
];

export const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120] as const;

/**
 * A saved task persisted in browser localStorage.
 * date is YYYY-MM-DD in the user's local timezone (or null if unscheduled).
 * time is HH:mm 24-hour format in the user's local timezone (or null if unscheduled).
 */
export interface TaskItem {
  id: string;
  title: string;
  date: string | null;
  time: string | null;
  durationMinutes: number;
  priority: TaskPriority;
  category: TaskCategory;
  done: boolean;
  createdAt: string;
  assignee?: string | null;
  notes?: string;
}

/**
 * A candidate task returned by Gemini waiting for user review before saving.
 * When date or time is unclear, Gemini sets the missing field(s) to null and
 * supplies a clarifying question instead of guessing.
 */
export interface DraftTask {
  draftId: string;
  selected: boolean;
  title: string;
  date: string | null;
  time: string | null;
  durationMinutes: number;
  priority: TaskPriority;
  category: TaskCategory;
  assignee: string | null;
  needsClarification: boolean;
  unclearFields: UnclearField[];
  clarificationQuestion: string | null;
}

export interface ParsePlanResponse {
  transcript: string;
  detectedLanguage: DetectedLanguage;
  tasks: Array<{
    title: string;
    date: string | null;
    time: string | null;
    durationMinutes: number;
    priority: TaskPriority;
    category: TaskCategory;
    assignee: string | null;
    needsClarification: boolean;
    unclearFields: UnclearField[];
    clarificationQuestion: string | null;
  }>;
}

export interface TargetTaskContext {
  id: string;
  title: string;
  date: string | null;
  time: string | null;
  durationMinutes: number;
  priority: TaskPriority;
  category: TaskCategory;
  assignee?: string | null;
}

export interface UserTimeContext {
  currentDate: string; // YYYY-MM-DD
  currentTime: string; // HH:mm
  dayOfWeek: string; // e.g. Saturday
  timeZone: string; // IANA tz e.g. Asia/Kolkata
}

export interface ReminderSettings {
  enabled: boolean;
  leadMinutes: number; // 0 = at start time, 5, 10, 15
}

export type ActiveView = 'today' | 'week' | 'all' | 'capture';
