import {
  TASK_CATEGORIES,
  type ReminderSettings,
  type TaskCategory,
  type TaskItem,
  type TaskPriority,
} from '../types/plan.ts';
import { isValidDateStr, isValidTimeStr } from './dateUtils.ts';

const TASKS_STORAGE_KEY = 'sayplan.tasks.v1';
const REMINDERS_STORAGE_KEY = 'sayplan.reminders.v1';
const FIRED_REMINDERS_KEY = 'sayplan.firedReminders.v1';
const THEME_STORAGE_KEY = 'sayplan.theme';

const VALID_PRIORITIES = new Set<TaskPriority>(['high', 'medium', 'low']);
const VALID_CATEGORIES = new Set<TaskCategory>(TASK_CATEGORIES);

/** Guards against corrupted or outdated localStorage records on load. */
function isValidTask(value: unknown): value is TaskItem {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.title !== 'string' || !r.title.trim()) return false;
  if (r.date !== null && !isValidDateStr(r.date)) return false;
  if (r.time !== null && !isValidTimeStr(r.time)) return false;
  if (typeof r.durationMinutes !== 'number' || !Number.isFinite(r.durationMinutes)) return false;
  if (!VALID_PRIORITIES.has(r.priority as TaskPriority)) return false;
  if (!VALID_CATEGORIES.has(r.category as TaskCategory)) return false;
  if (typeof r.done !== 'boolean') return false;
  if (typeof r.createdAt !== 'string') return false;
  if (r.assignee !== undefined && r.assignee !== null && typeof r.assignee !== 'string') return false;
  return true;
}

export function loadTasks(): TaskItem[] {
  try {
    const raw = localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidTask);
  } catch {
    return [];
  }
}

export function saveTasks(tasks: TaskItem[]): void {
  try {
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Ignore storage quota errors gracefully; caller still holds state in memory.
  }
}

export function loadReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) return { enabled: true, leadMinutes: 5 };
    const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      leadMinutes:
        typeof parsed.leadMinutes === 'number' && [0, 5, 10, 15].includes(parsed.leadMinutes)
          ? parsed.leadMinutes
          : 5,
    };
  } catch {
    return { enabled: true, leadMinutes: 5 };
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  try {
    localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors.
  }
}

/** Tracks which (taskId + scheduledTimestamp + leadMinutes) reminders already fired. */
export function loadFiredReminderKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_REMINDERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((k) => typeof k === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveFiredReminderKeys(keys: Set<string>): void {
  try {
    const list = Array.from(keys).slice(-200);
    localStorage.setItem(FIRED_REMINDERS_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota errors.
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore quota errors.
  }
}
