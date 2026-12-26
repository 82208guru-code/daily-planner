import { useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  Mic,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { TaskConflictDetail } from '../lib/conflictDetection.ts';
import { formatFriendlyDate, formatTime12h, formatTimeRange } from '../lib/dateUtils.ts';
import {
  DURATION_OPTIONS,
  TASK_CATEGORIES,
  type TaskCategory,
  type TaskItem,
  type TaskPriority,
} from '../types/plan.ts';

interface TaskRowProps {
  task: TaskItem;
  todayDate: string;
  conflicts: TaskConflictDetail[];
  showDate?: boolean;
  onToggleDone: (id: string) => void;
  onUpdateTask: (id: string, patch: Partial<TaskItem>) => void;
  onDeleteTask: (id: string) => void;
  onExportSingle: (task: TaskItem) => void;
  onVoiceAssign: (task: TaskItem) => void;
}

const PRIORITY_TEXT: Record<TaskPriority, string> = {
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
};

const PRIORITY_COLOR: Record<TaskPriority, string> = {
  high: 'text-[var(--danger)]',
  medium: 'text-[var(--warn)]',
  low: 'text-[var(--ink-muted)]',
};

export function TaskRow({
  task,
  todayDate,
  conflicts,
  showDate = false,
  onToggleDone,
  onUpdateTask,
  onDeleteTask,
  onExportSingle,
  onVoiceAssign,
}: TaskRowProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [date, setDate] = useState(task.date ?? '');
  const [time, setTime] = useState(task.time ?? '');
  const [durationMinutes, setDurationMinutes] = useState(task.durationMinutes);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [category, setCategory] = useState<TaskCategory>(task.category);
  const [assignee, setAssignee] = useState(task.assignee ?? '');

  const openEditor = () => {
    setTitle(task.title);
    setDate(task.date ?? '');
    setTime(task.time ?? '');
    setDurationMinutes(task.durationMinutes);
    setPriority(task.priority);
    setCategory(task.category);
    setAssignee(task.assignee ?? '');
    setEditing(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) return;
    onUpdateTask(task.id, {
      title: cleaned,
      date: date || null,
      time: time || null,
      durationMinutes,
      priority,
      category,
      assignee: assignee.trim() || null,
    });
    setEditing(false);
  };

  if (editing) {
    return (
      <form
        onSubmit={handleSave}
        className="py-4 px-4 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border)] flex flex-col gap-3"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Edit task title"
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--ink)]"
        />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <input
            type="date"
            value={date}
            aria-label="Edit task date"
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs tabular-nums text-[var(--ink)]"
          />
          <input
            type="time"
            value={time}
            aria-label="Edit task time"
            onChange={(e) => setTime(e.target.value)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs tabular-nums text-[var(--ink)]"
          />
          <select
            value={durationMinutes}
            aria-label="Edit task duration"
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--ink)]"
          >
            {DURATION_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
          <select
            value={priority}
            aria-label="Edit task priority"
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--ink)] capitalize"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            value={category}
            aria-label="Edit task category"
            onChange={(e) => setCategory(e.target.value as TaskCategory)}
            className="col-span-2 sm:col-span-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--ink)]"
          >
            {TASK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <input
          type="text"
          value={assignee}
          onChange={(e) => setAssignee(e.target.value)}
          placeholder="Assigned to (optional)"
          aria-label="Edit assignee"
          className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
        />
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="min-h-[36px] px-3 flex items-center gap-1 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
          <button
            type="submit"
            disabled={!title.trim()}
            className="min-h-[36px] px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Save changes
          </button>
        </div>
      </form>
    );
  }

  const hasConflict = !task.done && conflicts.length > 0;

  return (
    <article
      className={`group py-3.5 flex items-start gap-3 transition-opacity ${
        task.done ? 'opacity-60' : 'opacity-100'
      }`}
    >
      {/* 44x44 touch target wrapping the crisp checkbox */}
      <button
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.done ? `Mark "${task.title}" as active` : `Mark "${task.title}" as done`}
        onClick={() => onToggleDone(task.id)}
        className="-ml-2 -mt-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0 cursor-pointer"
      >
        <span
          className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
            task.done
              ? 'bg-[var(--success)] border-[var(--success)] text-white'
              : 'border-[var(--border-strong)] bg-[var(--surface)] group-hover:border-[var(--accent)]'
          }`}
        >
          {task.done && <Check className="w-3 h-3 stroke-[3]" />}
        </span>
      </button>

      {/* Main Content */}
      <div className="flex-1 min-w-0 pt-0.5">
        <p
          className={`text-[15px] font-medium leading-snug break-words ${
            task.done ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
          }`}
        >
          {task.title}
        </p>

        {/* Clean Unboxed Metadata (Zero-Pill Rule) */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-muted)] tabular-nums">
          {showDate && (
            <>
              <span>{task.date ? formatFriendlyDate(task.date, todayDate) : 'Unscheduled'}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="font-mono text-[11.5px]">
            {task.time ? formatTimeRange(task.time, task.durationMinutes) : 'No time set'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{task.category}</span>
          <span aria-hidden="true">·</span>
          <span className={`font-medium ${PRIORITY_COLOR[task.priority]}`}>
            {PRIORITY_TEXT[task.priority]}
          </span>
          {task.assignee?.trim() && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--ink)] font-medium">Assigned to {task.assignee.trim()}</span>
            </>
          )}
        </div>

        {/* Overlap Notice */}
        {hasConflict && (
          <div className="mt-2 inline-flex items-start gap-1.5 text-xs font-medium text-[var(--danger)] tabular-nums">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Overlaps with &ldquo;{conflicts[0].withTaskTitle}&rdquo; (
              {formatTime12h(conflicts[0].overlapStart)} – {formatTime12h(conflicts[0].overlapEnd)})
              {conflicts.length > 1 ? ` +${conflicts.length - 1} more` : ''}
            </span>
          </div>
        )}
      </div>

      {/* Row Actions */}
      <div className="flex items-center gap-0.5 shrink-0 -mr-1.5">
        {!task.done && (
          <button
            type="button"
            onClick={() => onVoiceAssign(task)}
            title="Assign or reschedule by voice"
            aria-label={`Assign "${task.title}" by voice`}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
          >
            <Mic className="w-4 h-4" />
          </button>
        )}
        {task.date && (
          <button
            type="button"
            onClick={() => onExportSingle(task)}
            title="Export to .ics calendar"
            aria-label={`Export "${task.title}" to .ics`}
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={openEditor}
          title="Edit task"
          aria-label={`Edit "${task.title}"`}
          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
        >
          <Pencil className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onDeleteTask(task.id)}
          title="Delete task"
          aria-label={`Delete "${task.title}"`}
          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </article>
  );
}
