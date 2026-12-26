import type { TaskItem } from '../types/plan.ts';
import { getTaskStartTimestamp } from './dateUtils.ts';

export interface DueReminder {
  key: string;
  task: TaskItem;
  leadMinutes: number;
  message: string;
}

/**
 * Finds tasks whose reminder trigger window is active right now while the app is open.
 * Fires once per (taskId, scheduledTimestamp, leadMinutes) and skips completed tasks
 * or tasks more than 2 minutes past their start time so old tasks never spam on reload.
 */
export function findDueReminders(
  tasks: TaskItem[],
  nowMs: number,
  leadMinutes: number,
  firedKeys: Set<string>
): DueReminder[] {
  const due: DueReminder[] = [];
  const leadMs = Math.max(0, leadMinutes) * 60_000;
  const maxStaleMs = 2 * 60_000;

  for (const task of tasks) {
    if (task.done || !task.date || !task.time) continue;
    const startMs = getTaskStartTimestamp(task.date, task.time);
    if (startMs === null) continue;

    const triggerMs = startMs - leadMs;
    const key = `${task.id}::${startMs}::${leadMinutes}`;
    if (firedKeys.has(key)) continue;

    if (nowMs >= triggerMs && nowMs <= startMs + maxStaleMs) {
      const minsLeft = Math.max(0, Math.round((startMs - nowMs) / 60_000));
      const message =
        minsLeft > 1
          ? `Starts in ${minsLeft} min (${task.category})`
          : minsLeft === 1
            ? `Starts in 1 min (${task.category})`
            : `Starting now (${task.category})`;

      due.push({ key, task, leadMinutes, message });
    }
  }

  return due;
}

export type NotificationStatus = NotificationPermission | 'unsupported';

export function getNotificationStatus(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}
