import type { TaskItem } from '../types/plan.ts';
import { addDays, isValidDateStr, isValidTimeStr, timeToMinutes } from './dateUtils.ts';

/** Escapes special characters per RFC 5545 Section 3.3.11 (TEXT values). */
function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Formats YYYY-MM-DD and HH:mm into local floating ICS datetime YYYYMMDDTHHMMSS. */
function formatIcsDateTime(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.replace(/-/g, '');
  const cleanTime = timeStr.replace(/:/g, '');
  return `${cleanDate}T${cleanTime}00`;
}

/** Formats a UTC Date as YYYYMMDDTHHMMSSZ for DTSTAMP. */
function formatIcsUtcStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

/** Adds minutes to a (dateStr, timeStr) pair, rolling over midnight into the next day cleanly. */
function addMinutesToDateTime(dateStr: string, timeStr: string, minutesToAdd: number): { date: string; time: string } {
  const total = timeToMinutes(timeStr) + Math.max(1, Math.round(minutesToAdd));
  const dayOffset = Math.floor(total / 1440);
  const minuteOfDay = ((total % 1440) + 1440) % 1440;
  const newDate = dayOffset === 0 ? dateStr : addDays(dateStr, dayOffset);
  const hh = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
  const mm = String(minuteOfDay % 60).padStart(2, '0');
  return { date: newDate, time: `${hh}:${mm}` };
}

/** Maps task priority to RFC 5545 numeric priority (1 = high, 5 = medium, 9 = low). */
function toIcsPriority(priority: TaskItem['priority']): number {
  if (priority === 'high') return 1;
  if (priority === 'medium') return 5;
  return 9;
}

/**
 * Generates an RFC 5545 iCalendar (.ics) string for the provided scheduled tasks.
 * Tasks without a valid calendar date are skipped because ICS events require DTSTART.
 */
export function generateIcsContent(
  tasks: TaskItem[],
  options: { timeZone?: string; leadMinutes?: number; calendarName?: string } = {}
): string {
  const stamp = formatIcsUtcStamp(new Date());
  const calendarName = escapeIcsText(options.calendarName ?? 'SayPlan Tasks');
  const leadMinutes = Math.max(0, Math.round(options.leadMinutes ?? 10));
  const tzId = options.timeZone?.trim();

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SayPlan//Voice Task Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${calendarName}`,
  ];

  if (tzId) {
    lines.push(`X-WR-TIMEZONE:${tzId}`);
  }

  for (const task of tasks) {
    if (!isValidDateStr(task.date)) continue;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${task.id}@sayplan.app`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`SUMMARY:${escapeIcsText(task.title)}`);
    lines.push(`CATEGORIES:${escapeIcsText(task.category)}`);
    lines.push(`PRIORITY:${toIcsPriority(task.priority)}`);
    lines.push(`STATUS:${task.done ? 'COMPLETED' : 'CONFIRMED'}`);

    const descriptionParts = [`Category: ${task.category}`, `Priority: ${task.priority}`];
    if (task.assignee?.trim()) descriptionParts.push(`Assigned to: ${task.assignee.trim()}`);
    if (task.notes?.trim()) descriptionParts.push(task.notes.trim());
    lines.push(`DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`);

    if (isValidTimeStr(task.time)) {
      const start = formatIcsDateTime(task.date, task.time);
      const endObj = addMinutesToDateTime(task.date, task.time, task.durationMinutes || 30);
      const end = formatIcsDateTime(endObj.date, endObj.time);

      if (tzId) {
        lines.push(`DTSTART;TZID=${tzId}:${start}`);
        lines.push(`DTEND;TZID=${tzId}:${end}`);
      } else {
        lines.push(`DTSTART:${start}`);
        lines.push(`DTEND:${end}`);
      }

      if (!task.done) {
        lines.push('BEGIN:VALARM');
        lines.push('ACTION:DISPLAY');
        lines.push(`DESCRIPTION:${escapeIcsText(task.title)}`);
        lines.push(`TRIGGER:-PT${leadMinutes}M`);
        lines.push('END:VALARM');
      }
    } else {
      // All-day event for tasks that have a date but no specific time.
      const startAllDay = task.date.replace(/-/g, '');
      const endAllDay = addDays(task.date, 1).replace(/-/g, '');
      lines.push(`DTSTART;VALUE=DATE:${startAllDay}`);
      lines.push(`DTEND;VALUE=DATE:${endAllDay}`);
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/** Triggers a browser download for the generated .ics calendar file. */
export function downloadIcsFile(
  tasks: TaskItem[],
  filename: string,
  options: { timeZone?: string; leadMinutes?: number; calendarName?: string } = {}
): number {
  const scheduled = tasks.filter((t) => isValidDateStr(t.date));
  if (scheduled.length === 0) return 0;

  const content = generateIcsContent(scheduled, options);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Release object URL after download initiation.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return scheduled.length;
}
