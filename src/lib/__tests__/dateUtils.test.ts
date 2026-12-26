import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  formatFriendlyDate,
  formatTime12h,
  formatTimeRange,
  getDayOfWeekIndex,
  getWeekDays,
  isValidDateStr,
  isValidTimeStr,
  isValidTimeZone,
  minutesToTime,
  resolveRelativeDate,
  timeToMinutes,
} from '../dateUtils.ts';
import { generateIcsContent } from '../icsExport.ts';
import type { TaskItem } from '../../types/plan.ts';

test('isValidDateStr accepts valid dates and rejects impossible calendar dates', () => {
  assert.equal(isValidDateStr('2026-12-26'), true);
  assert.equal(isValidDateStr('2024-02-29'), true); // leap year
  assert.equal(isValidDateStr('2026-02-29'), false); // non-leap year
  assert.equal(isValidDateStr('2026-02-30'), false);
  assert.equal(isValidDateStr('2026-13-01'), false);
  assert.equal(isValidDateStr('26-12-2026'), false);
  assert.equal(isValidDateStr(''), false);
});

test('isValidTimeStr validates strict 24-hour HH:mm format', () => {
  assert.equal(isValidTimeStr('00:00'), true);
  assert.equal(isValidTimeStr('09:05'), true);
  assert.equal(isValidTimeStr('23:59'), true);
  assert.equal(isValidTimeStr('24:00'), false);
  assert.equal(isValidTimeStr('12:60'), false);
  assert.equal(isValidTimeStr('9:05'), false);
  assert.equal(isValidTimeStr('09:05 AM'), false);
});

test('addDays rolls cleanly across month, year, and leap-year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
});

test('getDayOfWeekIndex is consistent across calendar dates', () => {
  // 2026-12-26 is Saturday (6)
  assert.equal(getDayOfWeekIndex('2026-12-26'), 6);
  // 2026-12-27 is Sunday (0)
  assert.equal(getDayOfWeekIndex('2026-12-27'), 0);
  // 2027-01-01 is Friday (5)
  assert.equal(getDayOfWeekIndex('2027-01-01'), 5);
});

test('resolveRelativeDate handles English, Hindi, and Hinglish relative words', () => {
  const ref = '2026-12-26'; // Saturday

  assert.equal(resolveRelativeDate('today', ref), '2026-12-26');
  assert.equal(resolveRelativeDate('aaj', ref), '2026-12-26');
  assert.equal(resolveRelativeDate('आज', ref), '2026-12-26');

  assert.equal(resolveRelativeDate('tomorrow', ref), '2026-12-27');
  assert.equal(resolveRelativeDate('kal', ref), '2026-12-27');
  assert.equal(resolveRelativeDate('कल', ref), '2026-12-27');

  assert.equal(resolveRelativeDate('parso', ref), '2026-12-28');
  assert.equal(resolveRelativeDate('day after tomorrow', ref), '2026-12-28');
  assert.equal(resolveRelativeDate('परसों', ref), '2026-12-28');

  assert.equal(resolveRelativeDate('Monday', ref), '2026-12-28');
  assert.equal(resolveRelativeDate('somvar', ref), '2026-12-28');
  assert.equal(resolveRelativeDate('Friday', ref), '2027-01-01');
  assert.equal(resolveRelativeDate('next friday', ref), '2027-01-01');
  // Same weekday moves to next week (+7 days)
  assert.equal(resolveRelativeDate('Saturday', ref), '2027-01-02');
  // Unknown / vague phrases return null rather than guessing
  assert.equal(resolveRelativeDate('sometime next month', ref), null);
});

test('time conversion and formatting helpers work accurately', () => {
  assert.equal(timeToMinutes('09:30'), 570);
  assert.equal(minutesToTime(570), '09:30');
  assert.equal(minutesToTime(1440, true), '24:00');
  assert.equal(formatTime12h('00:05'), '12:05 AM');
  assert.equal(formatTime12h('12:00'), '12:00 PM');
  assert.equal(formatTime12h('18:45'), '6:45 PM');
  assert.equal(formatTimeRange('09:30', 45), '9:30 AM – 10:15 AM');
});

test('getWeekDays returns 7 consecutive days including year rollover', () => {
  const days = getWeekDays('2026-12-28');
  assert.deepEqual(days, [
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ]);
});

test('formatFriendlyDate returns readable Today/Tomorrow labels', () => {
  assert.equal(formatFriendlyDate('2026-12-26', '2026-12-26'), 'Today · Dec 26');
  assert.equal(formatFriendlyDate('2026-12-27', '2026-12-26'), 'Tomorrow · Dec 27');
});

test('isValidTimeZone accepts valid IANA zones and rejects junk', () => {
  assert.equal(isValidTimeZone('Asia/Kolkata'), true);
  assert.equal(isValidTimeZone('America/Los_Angeles'), true);
  assert.equal(isValidTimeZone('Invalid/Zone_123'), false);
});

test('generateIcsContent produces valid RFC 5545 output with escaped text and VALARM', () => {
  const tasks: TaskItem[] = [
    {
      id: 't1',
      title: 'Team sync, Q1; Review',
      date: '2026-12-27',
      time: '10:00',
      durationMinutes: 45,
      priority: 'high',
      category: 'Work',
      assignee: 'Priya',
      done: false,
      createdAt: '2026-12-26T00:00:00.000Z',
    },
    {
      id: 't2',
      title: 'Pay rent',
      date: '2026-12-28',
      time: null,
      durationMinutes: 30,
      priority: 'medium',
      category: 'Finance',
      done: false,
      createdAt: '2026-12-26T00:00:00.000Z',
    },
    {
      id: 't3',
      title: 'Unscheduled idea',
      date: null,
      time: null,
      durationMinutes: 30,
      priority: 'low',
      category: 'Personal',
      done: false,
      createdAt: '2026-12-26T00:00:00.000Z',
    },
  ];

  const ics = generateIcsContent(tasks, { timeZone: 'Asia/Kolkata', leadMinutes: 10 });
  assert.ok(ics.includes('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('SUMMARY:Team sync\\, Q1\\; Review\r\n'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Kolkata:20261227T100000\r\n'));
  assert.ok(ics.includes('DTEND;TZID=Asia/Kolkata:20261227T104500\r\n'));
  assert.ok(ics.includes('TRIGGER:-PT10M\r\n'));
  assert.ok(ics.includes('Assigned to: Priya'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261228\r\n'));
  assert.ok(!ics.includes('Unscheduled idea'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});
