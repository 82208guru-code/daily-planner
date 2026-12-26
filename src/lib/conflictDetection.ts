/**
 * SayPlan — Task Overlap & Conflict Detection
 * ---------------------------------------------------------------------------
 * This standalone module detects scheduling overlaps between tasks on the same
 * calendar date using pure interval arithmetic (no AI, no external libraries).
 *
 * Interval Convention:
 *   Every scheduled task occupies the half-open interval [startMin, endMin),
 *   where startMin and endMin are minutes elapsed since midnight on `task.date`.
 *   Using a half-open interval means back-to-back tasks such as 09:00–09:30 and
 *   09:30–10:00 do NOT conflict (30 is the boundary, not an overlapping minute).
 *
 *   Two intervals [aStart, aEnd) and [bStart, bEnd) overlap if and only if:
 *       Math.max(aStart, bStart) < Math.min(aEnd, bEnd)
 *
 * Rules:
 *   1. Tasks missing a valid `date` or `time` are ignored (they have no fixed slot).
 *   2. Completed tasks (`done: true`) are ignored unless `includeCompleted` is set.
 *   3. Duration defaults to 30 minutes if omitted or invalid; clamped to >= 1 minute.
 *   4. Tasks extending past midnight are handled cleanly on their starting date
 *      (endMin may exceed 1440) and compared directly against same-day tasks.
 */

import { isValidDateStr, isValidTimeStr, minutesToTime, timeToMinutes } from './dateUtils.ts';

/** Minimal shape required to run conflict detection on either saved or draft tasks. */
export interface SchedulableTask {
  id: string;
  title: string;
  date: string | null;
  time: string | null;
  durationMinutes?: number;
  done?: boolean;
}

/** Describes a single overlapping pair of tasks on the same date. */
export interface TaskConflict {
  /** Calendar date (YYYY-MM-DD) on which the overlap occurs. */
  date: string;
  /** ID of the first task (earlier start time, or lexicographically first on ties). */
  taskAId: string;
  taskATitle: string;
  /** ID of the second task. */
  taskBId: string;
  taskBTitle: string;
  /** Start of the overlapping window (HH:mm). */
  overlapStart: string;
  /** End of the overlapping window (HH:mm, or "24:00" if ending exactly at midnight). */
  overlapEnd: string;
  /** Total overlapping minutes (always >= 1). */
  overlapMinutes: number;
}

/** Per-task conflict annotation used by UI cards to display exact warnings. */
export interface TaskConflictDetail {
  withTaskId: string;
  withTaskTitle: string;
  date: string;
  overlapStart: string;
  overlapEnd: string;
  overlapMinutes: number;
}

export interface ConflictDetectionOptions {
  /** Include tasks marked done when checking for overlaps. Defaults to false. */
  includeCompleted?: boolean;
  /** Fallback duration in minutes when a task does not specify a positive duration. */
  defaultDurationMinutes?: number;
}

interface NormalizedInterval {
  id: string;
  title: string;
  date: string;
  startMin: number;
  endMin: number;
}

/**
 * Normalizes a schedulable task into a [startMin, endMin) interval.
 * Returns null if the task is completed (when excluded) or lacks a valid date/time.
 */
function toInterval(
  task: SchedulableTask,
  includeCompleted: boolean,
  defaultDurationMinutes: number
): NormalizedInterval | null {
  if (!includeCompleted && task.done) {
    return null;
  }
  if (!isValidDateStr(task.date) || !isValidTimeStr(task.time)) {
    return null;
  }

  const startMin = timeToMinutes(task.time);
  const rawDuration =
    typeof task.durationMinutes === 'number' && Number.isFinite(task.durationMinutes)
      ? Math.round(task.durationMinutes)
      : defaultDurationMinutes;
  const duration = Math.max(1, rawDuration);

  return {
    id: task.id,
    title: task.title,
    date: task.date,
    startMin,
    endMin: startMin + duration,
  };
}

/**
 * Finds all overlapping task pairs in a list of tasks.
 *
 * Algorithm:
 *   1. Group valid intervals by calendar date (O(n)).
 *   2. For each date group, sort intervals by `startMin` ascending (O(k log k)).
 *   3. Sweep forward: for each interval `i`, inspect subsequent intervals `j > i`
 *      only while `intervals[j].startMin < intervals[i].endMin`. Because the array
 *      is sorted by `startMin`, once `intervals[j].startMin >= intervals[i].endMin`,
 *      no later interval can overlap with `i`, so we break early.
 *
 * This handles triple-bookings cleanly too: if A (9-11), B (9:30-10:30), and
 * C (10-12) all overlap, it reports (A, B), (A, C), and (B, C).
 */
export function detectConflicts(
  tasks: SchedulableTask[],
  options: ConflictDetectionOptions = {}
): TaskConflict[] {
  const includeCompleted = options.includeCompleted ?? false;
  const defaultDurationMinutes = Math.max(1, options.defaultDurationMinutes ?? 30);

  // Step 1: bucket eligible tasks by date.
  const byDate = new Map<string, NormalizedInterval[]>();
  for (const task of tasks) {
    const interval = toInterval(task, includeCompleted, defaultDurationMinutes);
    if (!interval) continue;
    const bucket = byDate.get(interval.date);
    if (bucket) {
      bucket.push(interval);
    } else {
      byDate.set(interval.date, [interval]);
    }
  }

  const conflicts: TaskConflict[] = [];

  // Process dates in chronological order for deterministic output.
  const sortedDates = Array.from(byDate.keys()).sort();

  for (const date of sortedDates) {
    const intervals = byDate.get(date)!;
    if (intervals.length < 2) continue;

    // Step 2: sort by start time, then end time, then ID for deterministic pairing.
    intervals.sort((a, b) => {
      if (a.startMin !== b.startMin) return a.startMin - b.startMin;
      if (a.endMin !== b.endMin) return a.endMin - b.endMin;
      return a.id.localeCompare(b.id);
    });

    // Step 3: sweep-line overlap check with early exit.
    for (let i = 0; i < intervals.length; i++) {
      const current = intervals[i];

      for (let j = i + 1; j < intervals.length; j++) {
        const candidate = intervals[j];

        // Sorted order guarantees no later task can start before current ends.
        if (candidate.startMin >= current.endMin) {
          break;
        }

        const overlapStartMin = Math.max(current.startMin, candidate.startMin);
        const overlapEndMin = Math.min(current.endMin, candidate.endMin);
        const overlapMinutes = overlapEndMin - overlapStartMin;

        if (overlapMinutes > 0) {
          conflicts.push({
            date,
            taskAId: current.id,
            taskATitle: current.title,
            taskBId: candidate.id,
            taskBTitle: candidate.title,
            overlapStart: minutesToTime(overlapStartMin),
            overlapEnd: minutesToTime(overlapEndMin, overlapEndMin === 1440),
            overlapMinutes,
          });
        }
      }
    }
  }

  return conflicts;
}

/**
 * Builds a lookup map from task ID -> list of overlapping task details.
 * Makes rendering inline conflict notices on task cards an O(1) lookup.
 */
export function buildConflictMap(conflicts: TaskConflict[]): Record<string, TaskConflictDetail[]> {
  const map: Record<string, TaskConflictDetail[]> = {};

  const push = (id: string, detail: TaskConflictDetail) => {
    if (!map[id]) map[id] = [];
    map[id].push(detail);
  };

  for (const conflict of conflicts) {
    push(conflict.taskAId, {
      withTaskId: conflict.taskBId,
      withTaskTitle: conflict.taskBTitle,
      date: conflict.date,
      overlapStart: conflict.overlapStart,
      overlapEnd: conflict.overlapEnd,
      overlapMinutes: conflict.overlapMinutes,
    });
    push(conflict.taskBId, {
      withTaskId: conflict.taskAId,
      withTaskTitle: conflict.taskATitle,
      date: conflict.date,
      overlapStart: conflict.overlapStart,
      overlapEnd: conflict.overlapEnd,
      overlapMinutes: conflict.overlapMinutes,
    });
  }

  return map;
}

/**
 * Checks a set of candidate draft tasks against existing saved tasks AND
 * against each other before the user confirms saving.
 *
 * Returns a conflict map keyed by draft ID (only including entries for drafts
 * that actually collide with another draft or an active saved task).
 */
export function detectDraftConflicts(
  draftTasks: SchedulableTask[],
  existingTasks: SchedulableTask[],
  options: ConflictDetectionOptions = {}
): Record<string, TaskConflictDetail[]> {
  const draftIds = new Set(draftTasks.map((t) => t.id));
  const combined = [...existingTasks, ...draftTasks];
  const allConflicts = detectConflicts(combined, options);
  const fullMap = buildConflictMap(allConflicts);

  const draftMap: Record<string, TaskConflictDetail[]> = {};
  for (const id of draftIds) {
    if (fullMap[id] && fullMap[id].length > 0) {
      draftMap[id] = fullMap[id];
    }
  }
  return draftMap;
}
