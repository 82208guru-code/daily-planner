import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Mic,
  Search,
  Trash2,
} from 'lucide-react';
import {
  buildConflictMap,
  detectConflicts,
  type TaskConflict,
} from '../lib/conflictDetection.ts';
import {
  formatFriendlyDate,
  formatTime12h,
  getDayChipParts,
  getWeekDays,
} from '../lib/dateUtils.ts';
import type { ActiveView, TaskItem } from '../types/plan.ts';
import { InlineVoiceAssignBar } from './InlineVoiceAssignBar.tsx';
import { ManualTaskForm } from './ManualTaskForm.tsx';
import { TaskRow } from './TaskRow.tsx';

export type InlineVoiceTarget =
  | { kind: 'date'; date: string }
  | { kind: 'task'; task: TaskItem }
  | null;

interface ScheduleViewProps {
  view: Exclude<ActiveView, 'capture'>;
  tasks: TaskItem[];
  todayDate: string;
  isSubmitting: boolean;
  voiceTarget: InlineVoiceTarget;
  onStartVoiceForDate: (date: string) => void;
  onStartVoiceForTask: (task: TaskItem) => void;
  onCloseVoiceTarget: () => void;
  onInlineVoiceRecorded: (blob: Blob, mimeType: string, target: Exclude<InlineVoiceTarget, null>) => Promise<void>;
  onToggleDone: (id: string) => void;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => void;
  onDeleteTask: (id: string) => void;
  onAddManual: (task: Omit<TaskItem, 'id' | 'createdAt' | 'done'>) => void;
  onExportSingle: (task: TaskItem) => void;
  onClearCompleted: () => void;
  onJumpToCapture: () => void;
}

type AllFilter = 'all' | 'active' | 'done' | 'conflicts';

function sortTasksChronologically(a: TaskItem, b: TaskItem): number {
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
  if (a.date && !b.date) return -1;
  if (!a.date && b.date) return 1;
  if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time);
  if (a.time && !b.time) return -1;
  if (!a.time && b.time) return 1;
  const pRank = { high: 0, medium: 1, low: 2 };
  return pRank[a.priority] - pRank[b.priority];
}

function ConflictBanner({ conflicts }: { conflicts: TaskConflict[] }) {
  if (conflicts.length === 0) return null;
  const first = conflicts[0];
  return (
    <div
      role="status"
      className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 flex items-start gap-2.5 mb-5"
    >
      <AlertTriangle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
      <div className="text-xs leading-relaxed text-[var(--danger)]">
        <span className="font-semibold">
          {conflicts.length} time {conflicts.length === 1 ? 'overlap' : 'overlaps'} detected.
        </span>{' '}
        <span className="tabular-nums">
          &ldquo;{first.taskATitle}&rdquo; and &ldquo;{first.taskBTitle}&rdquo; collide on{' '}
          {first.date} ({formatTime12h(first.overlapStart)} – {formatTime12h(first.overlapEnd)}).
          {conflicts.length > 1 ? ` Check highlighted tasks below.` : ''}
        </span>
      </div>
    </div>
  );
}

export function ScheduleView({
  view,
  tasks,
  todayDate,
  isSubmitting,
  voiceTarget,
  onStartVoiceForDate,
  onStartVoiceForTask,
  onCloseVoiceTarget,
  onInlineVoiceRecorded,
  onToggleDone,
  onUpdateTask,
  onDeleteTask,
  onAddManual,
  onExportSingle,
  onClearCompleted,
  onJumpToCapture,
}: ScheduleViewProps) {
  const [selectedWeekDay, setSelectedWeekDay] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [allFilter, setAllFilter] = useState<AllFilter>('all');

  const weekDays = useMemo(() => getWeekDays(todayDate), [todayDate]);

  // Run the standalone overlap detector across all active tasks.
  const allConflicts = useMemo(() => detectConflicts(tasks), [tasks]);
  const conflictMap = useMemo(() => buildConflictMap(allConflicts), [allConflicts]);

  const completedCount = useMemo(() => tasks.filter((t) => t.done).length, [tasks]);

  // Today view data
  const todayTasks = useMemo(
    () => tasks.filter((t) => t.date === todayDate).sort(sortTasksChronologically),
    [tasks, todayDate]
  );
  const unscheduledTasks = useMemo(
    () => tasks.filter((t) => t.date === null && !t.done).sort(sortTasksChronologically),
    [tasks]
  );
  const todayConflicts = useMemo(
    () => allConflicts.filter((c) => c.date === todayDate),
    [allConflicts, todayDate]
  );

  // Week view data
  const weekTasksByDate = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const day of weekDays) {
      map.set(day, []);
    }
    for (const task of tasks) {
      if (task.date && map.has(task.date)) {
        map.get(task.date)!.push(task);
      }
    }
    for (const [, list] of map.entries()) {
      list.sort(sortTasksChronologically);
    }
    return map;
  }, [tasks, weekDays]);

  const weekConflicts = useMemo(
    () => allConflicts.filter((c) => weekDays.includes(c.date)),
    [allConflicts, weekDays]
  );

  const visibleWeekDays =
    selectedWeekDay === 'all' ? weekDays : weekDays.filter((d) => d === selectedWeekDay);

  // All view data
  const filteredAllTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (allFilter === 'active' && t.done) return false;
        if (allFilter === 'done' && !t.done) return false;
        if (allFilter === 'conflicts' && (!conflictMap[t.id] || t.done)) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.date ?? '').includes(q)
        );
      })
      .sort(sortTasksChronologically);
  }, [tasks, searchQuery, allFilter, conflictMap]);

  const renderInlineVoiceBar = () => {
    if (!voiceTarget) return null;
    const isTask = voiceTarget.kind === 'task';
    const label = isTask
      ? `Voice assign: "${voiceTarget.task.title}"`
      : `Record plan for ${formatFriendlyDate(voiceTarget.date, todayDate)}`;
    const hint = isTask
      ? 'Say a date, time, or person — e.g. "tomorrow 10 AM, assign to Priya"'
      : 'Speak your plan in English, Hindi, or Hinglish';

    return (
      <InlineVoiceAssignBar
        key={isTask ? `task-${voiceTarget.task.id}` : `date-${voiceTarget.date}`}
        label={label}
        hint={hint}
        isSubmitting={isSubmitting}
        onRecorded={(blob, mimeType) => onInlineVoiceRecorded(blob, mimeType, voiceTarget)}
        onClose={onCloseVoiceTarget}
        onFallbackToText={onJumpToCapture}
      />
    );
  };

  if (view === 'today') {
    const activeToday = todayTasks.filter((t) => !t.done).length;
    return (
      <section aria-label="Today's tasks" className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-xl font-semibold text-[var(--ink)]">Today</h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums">
              {formatFriendlyDate(todayDate, todayDate)} · {activeToday} remaining
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => onStartVoiceForDate(todayDate)}
              className="min-h-[38px] px-3 flex items-center gap-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Voice assign</span>
            </button>
            <ManualTaskForm defaultDate={todayDate} onAdd={onAddManual} />
            {completedCount > 0 && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear done</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4">
          {renderInlineVoiceBar()}
          <ConflictBanner conflicts={todayConflicts} />

          {todayTasks.length === 0 ? (
            <div className="py-10 text-center flex flex-col items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-[var(--surface-subtle)] flex items-center justify-center text-[var(--ink-muted)]">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="max-w-sm">
                <p className="text-sm font-medium text-[var(--ink)]">Nothing scheduled for today</p>
                <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                  Record a quick voice note in English, Hindi, or Hinglish—or add a task manually above.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStartVoiceForDate(todayDate)}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Record &amp; assign a plan</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {todayTasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  todayDate={todayDate}
                  conflicts={conflictMap[task.id] ?? []}
                  onToggleDone={onToggleDone}
                  onUpdateTask={onUpdateTask}
                  onDeleteTask={onDeleteTask}
                  onExportSingle={onExportSingle}
                  onVoiceAssign={onStartVoiceForTask}
                />
              ))}
            </div>
          )}

          {/* Unscheduled inbox tucked cleanly underneath */}
          {unscheduledTasks.length > 0 && (
            <div className="mt-8 pt-5 border-t border-[var(--border)]">
              <h3 className="text-sm font-semibold text-[var(--ink)] mb-1">
                Needs a date ({unscheduledTasks.length})
              </h3>
              <p className="text-xs text-[var(--ink-muted)] mb-3">
                Tasks saved without a date. Edit to schedule them.
              </p>
              <div className="divide-y divide-[var(--border)]">
                {unscheduledTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    todayDate={todayDate}
                    conflicts={[]}
                    showDate
                    onToggleDone={onToggleDone}
                    onUpdateTask={onUpdateTask}
                    onDeleteTask={onDeleteTask}
                    onExportSingle={onExportSingle}
                    onVoiceAssign={onStartVoiceForTask}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  if (view === 'week') {
    const weekTotal = weekDays.reduce(
      (sum, d) => sum + (weekTasksByDate.get(d)?.filter((t) => !t.done).length ?? 0),
      0
    );

    return (
      <section aria-label="Week schedule" className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[var(--border)]">
          <div>
            <h2 className="text-xl font-semibold text-[var(--ink)]">Next 7 days</h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums">
              {weekTotal} active {weekTotal === 1 ? 'task' : 'tasks'} · {weekConflicts.length}{' '}
              {weekConflicts.length === 1 ? 'overlap' : 'overlaps'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() =>
                onStartVoiceForDate(selectedWeekDay === 'all' ? todayDate : selectedWeekDay)
              }
              className="min-h-[38px] px-3 flex items-center gap-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Voice assign</span>
            </button>
            <ManualTaskForm
              defaultDate={selectedWeekDay === 'all' ? todayDate : selectedWeekDay}
              onAdd={onAddManual}
            />
          </div>
        </div>

        {/* Interactive 7-day selector strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-4 -mx-1 px-1">
          <button
            type="button"
            onClick={() => setSelectedWeekDay('all')}
            className={`min-h-[58px] px-3.5 rounded-xl text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
              selectedWeekDay === 'all'
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--surface-subtle)] text-[var(--ink)] hover:bg-[var(--border)]'
            }`}
          >
            All 7
          </button>
          {weekDays.map((day) => {
            const parts = getDayChipParts(day);
            const dayTasks = weekTasksByDate.get(day) ?? [];
            const activeCount = dayTasks.filter((t) => !t.done).length;
            const hasConflict = weekConflicts.some((c) => c.date === day);
            const isActive = selectedWeekDay === day;
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedWeekDay(day)}
                className={`min-w-[54px] min-h-[58px] px-2.5 py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--ink)] hover:bg-[var(--border)]'
                }`}
              >
                <span className={`text-[10.5px] font-medium ${isActive ? 'text-white/85' : 'text-[var(--ink-muted)]'}`}>
                  {parts.weekdayShort}
                </span>
                <span className="text-sm font-semibold tabular-nums leading-none">
                  {parts.dayNumber}
                </span>
                <span
                  className={`text-[10px] tabular-nums leading-none mt-0.5 ${
                    hasConflict && !isActive
                      ? 'text-[var(--danger)] font-semibold'
                      : isActive
                        ? 'text-white/85'
                        : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {hasConflict ? `${activeCount}!` : activeCount > 0 ? activeCount : '·'}
                </span>
              </button>
            );
          })}
        </div>

        {renderInlineVoiceBar()}
        <ConflictBanner
          conflicts={
            selectedWeekDay === 'all'
              ? weekConflicts
              : weekConflicts.filter((c) => c.date === selectedWeekDay)
          }
        />

        <div className="flex flex-col gap-6">
          {visibleWeekDays.map((day) => {
            const dayTasks = weekTasksByDate.get(day) ?? [];
            const dayHasConflict = weekConflicts.some((c) => c.date === day);
            return (
              <div key={day} className="pt-1">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
                  <h3 className="text-sm font-semibold text-[var(--ink)]">
                    {formatFriendlyDate(day, todayDate)}
                  </h3>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs tabular-nums ${
                        dayHasConflict ? 'text-[var(--danger)] font-medium' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {dayTasks.length === 0
                        ? 'Open day'
                        : `${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'}${
                            dayHasConflict ? ' · overlap' : ''
                          }`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStartVoiceForDate(day)}
                      title={`Assign a plan to ${formatFriendlyDate(day, todayDate)} by voice`}
                      aria-label={`Assign a plan to ${formatFriendlyDate(day, todayDate)} by voice`}
                      className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {dayTasks.length === 0 ? (
                  <p className="py-3 text-xs text-[var(--ink-muted)]">No tasks scheduled.</p>
                ) : (
                  <div className="divide-y divide-[var(--border)]">
                    {dayTasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        todayDate={todayDate}
                        conflicts={conflictMap[task.id] ?? []}
                        onToggleDone={onToggleDone}
                        onUpdateTask={onUpdateTask}
                        onDeleteTask={onDeleteTask}
                        onExportSingle={onExportSingle}
                        onVoiceAssign={onStartVoiceForTask}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // All Tasks View
  return (
    <section aria-label="All tasks" className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[var(--border)]">
        <div>
          <h2 className="text-xl font-semibold text-[var(--ink)]">All tasks</h2>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5 tabular-nums">
            {tasks.length} saved locally in this browser
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onStartVoiceForDate(todayDate)}
            className="min-h-[38px] px-3 flex items-center gap-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Voice assign</span>
          </button>
          <ManualTaskForm defaultDate={todayDate} onAdd={onAddManual} />
          {completedCount > 0 && (
            <button
              type="button"
              onClick={onClearCompleted}
              className="min-h-[36px] px-2.5 flex items-center gap-1.5 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear done</span>
            </button>
          )}
        </div>
      </div>

      {/* Search + Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 py-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title, category, or YYYY-MM-DD"
            className="w-full min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--canvas)] pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] overflow-x-auto shrink-0">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'done', label: 'Done' },
              { id: 'conflicts', label: `Overlaps (${Object.keys(conflictMap).length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAllFilter(tab.id)}
              className={`min-h-[32px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                allFilter === tab.id
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {renderInlineVoiceBar()}
      <ConflictBanner conflicts={allConflicts} />

      {filteredAllTasks.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium text-[var(--ink)]">
            {tasks.length === 0 ? 'Your task list is empty' : 'No tasks match this filter'}
          </p>
          <p className="text-xs text-[var(--ink-muted)] mt-1">
            {tasks.length === 0
              ? 'Speak or type a plan to get started.'
              : 'Try clearing the search query or switching filter tabs.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {filteredAllTasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              todayDate={todayDate}
              conflicts={conflictMap[task.id] ?? []}
              showDate
              onToggleDone={onToggleDone}
              onUpdateTask={onUpdateTask}
              onDeleteTask={onDeleteTask}
              onExportSingle={onExportSingle}
              onVoiceAssign={onStartVoiceForTask}
            />
          ))}
        </div>
      )}
    </section>
  );
}
