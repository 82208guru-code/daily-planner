import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  DURATION_OPTIONS,
  TASK_CATEGORIES,
  type TaskCategory,
  type TaskItem,
  type TaskPriority,
} from '../types/plan.ts';

interface ManualTaskFormProps {
  defaultDate: string | null;
  onAdd: (task: Omit<TaskItem, 'id' | 'createdAt' | 'done'>) => void;
}

export function ManualTaskForm({ defaultDate, onAdd }: ManualTaskFormProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate ?? '');
  const [time, setTime] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState<TaskCategory>('Personal');
  const [assignee, setAssignee] = useState('');

  const reset = () => {
    setTitle('');
    setDate(defaultDate ?? '');
    setTime('');
    setDurationMinutes(30);
    setPriority('medium');
    setCategory('Personal');
    setAssignee('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) return;
    onAdd({
      title: cleaned,
      date: date || null,
      time: time || null,
      durationMinutes,
      priority,
      category,
      assignee: assignee.trim() || null,
    });
    reset();
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setDate(defaultDate ?? '');
          setOpen(true);
        }}
        className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <Plus className="w-4 h-4" />
        <span>Add task</span>
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 flex flex-col gap-3 mt-3"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[var(--ink)]">Add a task manually</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close manual task form"
          className="text-[var(--ink-muted)] hover:text-[var(--ink)] p-1 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Task title"
        autoFocus
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
      />
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <input
          type="date"
          value={date}
          aria-label="Date"
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs tabular-nums text-[var(--ink)]"
        />
        <input
          type="time"
          value={time}
          aria-label="Time"
          onChange={(e) => setTime(e.target.value)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs tabular-nums text-[var(--ink)]"
        />
        <select
          value={durationMinutes}
          aria-label="Duration"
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
          aria-label="Priority"
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--ink)]"
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select
          value={category}
          aria-label="Category"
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
        placeholder="Assign to (optional, e.g. Priya)"
        aria-label="Assignee"
        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
      />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!title.trim()}
          className="min-h-[36px] px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          Add task
        </button>
      </div>
    </form>
  );
}
