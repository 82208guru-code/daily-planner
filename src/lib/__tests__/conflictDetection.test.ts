import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildConflictMap,
  detectConflicts,
  detectDraftConflicts,
  type SchedulableTask,
} from '../conflictDetection.ts';

const base = (overrides: Partial<SchedulableTask> & { id: string; title: string }): SchedulableTask => ({
  date: '2026-12-27',
  time: '10:00',
  durationMinutes: 60,
  done: false,
  ...overrides,
});

test('detects a simple partial overlap on the same date', () => {
  const tasks = [
    base({ id: 'a', title: 'Standup', time: '09:00', durationMinutes: 45 }),
    base({ id: 'b', title: 'Dentist', time: '09:30', durationMinutes: 30 }),
  ];

  const conflicts = detectConflicts(tasks);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].date, '2026-12-27');
  assert.equal(conflicts[0].taskAId, 'a');
  assert.equal(conflicts[0].taskBId, 'b');
  assert.equal(conflicts[0].overlapStart, '09:30');
  assert.equal(conflicts[0].overlapEnd, '09:45');
  assert.equal(conflicts[0].overlapMinutes, 15);
});

test('treats back-to-back tasks as non-overlapping', () => {
  const tasks = [
    base({ id: 'a', title: 'Call 1', time: '10:00', durationMinutes: 30 }),
    base({ id: 'b', title: 'Call 2', time: '10:30', durationMinutes: 30 }),
  ];

  assert.deepEqual(detectConflicts(tasks), []);
});

test('ignores tasks on different dates', () => {
  const tasks = [
    base({ id: 'a', title: 'Gym', date: '2026-12-27', time: '08:00', durationMinutes: 60 }),
    base({ id: 'b', title: 'Gym', date: '2026-12-28', time: '08:00', durationMinutes: 60 }),
  ];

  assert.deepEqual(detectConflicts(tasks), []);
});

test('detects nested/contained tasks accurately', () => {
  const tasks = [
    base({ id: 'outer', title: 'Deep work block', time: '13:00', durationMinutes: 120 }),
    base({ id: 'inner', title: 'Quick sync', time: '13:30', durationMinutes: 15 }),
  ];

  const conflicts = detectConflicts(tasks);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].overlapStart, '13:30');
  assert.equal(conflicts[0].overlapEnd, '13:45');
  assert.equal(conflicts[0].overlapMinutes, 15);
});

test('detects all pairwise collisions in a triple-booking', () => {
  const tasks = [
    base({ id: 'a', title: 'Block A', time: '09:00', durationMinutes: 120 }), // 09:00-11:00
    base({ id: 'b', title: 'Block B', time: '09:30', durationMinutes: 60 }),  // 09:30-10:30
    base({ id: 'c', title: 'Block C', time: '10:00', durationMinutes: 90 }),  // 10:00-11:30
  ];

  const conflicts = detectConflicts(tasks);
  assert.equal(conflicts.length, 3);
  const pairs = conflicts.map((c) => `${c.taskAId}-${c.taskBId}`);
  assert.deepEqual(pairs, ['a-b', 'a-c', 'b-c']);
});

test('skips completed tasks by default and includes them when requested', () => {
  const tasks = [
    base({ id: 'a', title: 'Old call', time: '11:00', durationMinutes: 60, done: true }),
    base({ id: 'b', title: 'New call', time: '11:15', durationMinutes: 30, done: false }),
  ];

  assert.equal(detectConflicts(tasks).length, 0);
  assert.equal(detectConflicts(tasks, { includeCompleted: true }).length, 1);
});

test('ignores tasks with missing date or missing time', () => {
  const tasks = [
    base({ id: 'a', title: 'No date', date: null, time: '10:00' }),
    base({ id: 'b', title: 'No time', date: '2026-12-27', time: null }),
    base({ id: 'c', title: 'Scheduled', date: '2026-12-27', time: '10:00' }),
  ];

  assert.deepEqual(detectConflicts(tasks), []);
});

test('defaults omitted duration to 30 minutes', () => {
  const tasks = [
    base({ id: 'a', title: 'Default 30m', time: '14:00', durationMinutes: undefined }),
    base({ id: 'b', title: 'Starts at 14:20', time: '14:20', durationMinutes: 15 }),
  ];

  const conflicts = detectConflicts(tasks);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].overlapMinutes, 10);
});

test('handles tasks ending right at midnight without wrap bugs', () => {
  const tasks = [
    base({ id: 'a', title: 'Late deploy', time: '23:30', durationMinutes: 30 }),
    base({ id: 'b', title: 'Check logs', time: '23:45', durationMinutes: 30 }),
  ];

  const conflicts = detectConflicts(tasks);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].overlapStart, '23:45');
  assert.equal(conflicts[0].overlapEnd, '24:00');
  assert.equal(conflicts[0].overlapMinutes, 15);
});

test('buildConflictMap indexes both sides of each conflict', () => {
  const tasks = [
    base({ id: 'a', title: 'Morning sync', time: '09:00', durationMinutes: 60 }),
    base({ id: 'b', title: 'Client call', time: '09:30', durationMinutes: 30 }),
  ];

  const map = buildConflictMap(detectConflicts(tasks));
  assert.equal(map.a[0].withTaskId, 'b');
  assert.equal(map.b[0].withTaskId, 'a');
  assert.equal(map.a[0].overlapMinutes, 30);
});

test('detectDraftConflicts catches draft-vs-saved AND draft-vs-draft collisions', () => {
  const existing = [
    base({ id: 'saved-1', title: 'Team standup', time: '10:00', durationMinutes: 30 }),
  ];
  const drafts = [
    base({ id: 'draft-1', title: 'Dentist', time: '10:15', durationMinutes: 45 }),
    base({ id: 'draft-2', title: 'Coffee with Rohit', time: '10:45', durationMinutes: 30 }),
    base({ id: 'draft-3', title: 'Gym', time: '18:00', durationMinutes: 60 }),
  ];

  const draftMap = detectDraftConflicts(drafts, existing);
  assert.equal(draftMap['draft-1'].length, 2);
  assert.equal(draftMap['draft-2'].length, 1);
  assert.equal(draftMap['draft-2'][0].withTaskId, 'draft-1');
  assert.equal(draftMap['draft-3'], undefined);
  assert.equal(draftMap['saved-1'], undefined);
});
