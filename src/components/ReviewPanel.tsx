import { useMemo } from 'react';
import {
  AlertTriangle,
  Check,
  HelpCircle,
  Trash2,
  X,
} from 'lucide-react';
import { detectDraftConflicts } from '../lib/conflictDetection.ts';
import { addDays, formatTime12h } from '../lib/dateUtils.ts';
import {
  DURATION_OPTIONS,
  TASK_CATEGORIES,
  type DetectedLanguage,
  type DraftTask,
  type TaskCategory,
  type TaskItem,
  type TaskPriority,
} from '../types/plan.ts';

interface ReviewPanelProps {
  transcript: string;
  detectedLanguage: DetectedLanguage;
  drafts: DraftTask[];
  existingTasks: TaskItem[];
  todayDate: string;
  onUpdateDraft: (draftId: string, patch: Partial<DraftTask>) => void;
  onRemoveDraft: (draftId: string) => void;
  onConfirmSave: () => void;
  onDiscard: () => void;
  updatingTaskId?: string | null;
  updatingTaskTitle?: string | null;
}

const QUICK_TIMES = [
  { label: '9:00 AM', value: '09:00' },
  { label: '12:00 PM', value: '12:00' },
  { label: '3:00 PM', value: '15:00' },
  { label: '6:00 PM', value: '18:00' },
];

export function ReviewPanel({
  transcript,
  detectedLanguage,
  drafts,
  existingTasks,
  todayDate,
  onUpdateDraft,
  onRemoveDraft,
  onConfirmSave,
  onDiscard,
  updatingTaskId,
  updatingTaskTitle,
}: ReviewPanelProps) {
  const selectedDrafts = drafts.filter((d) => d.selected);
  const unresolvedCount = selectedDrafts.filter((d) => !d.date || !d.time).length;

  // Check selected drafts against existing saved tasks AND each other in real time.
  const draftConflicts = useMemo(() => {
    const schedulable = selectedDrafts.map((d) => ({
      id: d.draftId,
      title: d.title,
      date: d.date,
      time: d.time,
      durationMinutes: d.durationMinutes,
      done: false,
    }));
    const baseExisting = updatingTaskId
      ? existingTasks.filter((t) => t.id !== updatingTaskId)
      : existingTasks;
    return detectDraftConflicts(schedulable, baseExisting);
  }, [selectedDrafts, existingTasks, updatingTaskId]);

  const conflictDraftCount = Object.keys(draftConflicts).length;

  const quickDates = [
    { label: 'Today', value: todayDate },
    { label: 'Tomorrow', value: addDays(todayDate, 1) },
    { label: 'In 2 days', value: addDays(todayDate, 2) },
  ];

  return (
    <section
      aria-label="Review extracted tasks"
      className="rounded-2xl bg-[var(--surface)] border border-[var(--border-strong)] p-5 sm:p-6 animate-subtle-rise"
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">
            {updatingTaskTitle ? `Assign "${updatingTaskTitle}"` : 'Review before saving'}
          </h2>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            Transcript · {detectedLanguage} · {updatingTaskTitle ? 'confirm update' : `${drafts.length} ${drafts.length === 1 ? 'task' : 'tasks'} found`}
          </p>
        </div>
        <button
          type="button"
          onClick={onDiscard}
          aria-label="Discard review"
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Transcript */}
      {transcript && (
        <div className="rounded-xl bg-[var(--surface-subtle)] px-4 py-3 mb-5">
          <p className="text-sm text-[var(--ink)] leading-relaxed">&ldquo;{transcript}&rdquo;</p>
        </div>
      )}

      {drafts.length === 0 ? (
        <div className="py-6 text-center">
          <p className="text-sm text-[var(--ink-muted)]">
            No actionable tasks were detected in that message. Try adding a clear plan or time.
          </p>
          <button
            type="button"
            onClick={onDiscard}
            className="mt-4 min-h-[40px] px-4 rounded-xl border border-[var(--border)] text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Close
          </button>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-[var(--border)]">
          {drafts.map((draft) => {
            const missingDate = !draft.date;
            const missingTime = !draft.time;
            const needsPrompt = missingDate || missingTime || draft.needsClarification;
            const conflicts = draftConflicts[draft.draftId] ?? [];

            return (
              <div
                key={draft.draftId}
                className={`py-4 first:pt-1 last:pb-2 transition-opacity ${
                  draft.selected ? 'opacity-100' : 'opacity-55'
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Selection Checkbox */}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={draft.selected}
                    aria-label={`Include "${draft.title}"`}
                    onClick={() => onUpdateDraft(draft.draftId, { selected: !draft.selected })}
                    className={`mt-1 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      draft.selected
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--surface)]'
                    }`}
                  >
                    {draft.selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>

                  <div className="flex-1 min-w-0 flex flex-col gap-3">
                    {/* Editable Title + Remove */}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={draft.title}
                        aria-label="Task title"
                        onChange={(e) => onUpdateDraft(draft.draftId, { title: e.target.value })}
                        className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-3 py-2 text-sm font-medium text-[var(--ink)] focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => onRemoveDraft(draft.draftId)}
                        aria-label={`Remove "${draft.title}"`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Date / Time / Duration / Priority / Category Controls */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <label className="flex flex-col gap-1 col-span-1">
                        <span className="text-[11px] font-medium text-[var(--ink-muted)]">Date</span>
                        <input
                          type="date"
                          value={draft.date ?? ''}
                          onChange={(e) => {
                            const val = e.target.value || null;
                            const nextUnclear = draft.unclearFields.filter((f) =>
                              f === 'date' ? !val : true
                            );
                            onUpdateDraft(draft.draftId, {
                              date: val,
                              unclearFields: nextUnclear,
                              needsClarification: nextUnclear.length > 0 && (!val || !draft.time),
                            });
                          }}
                          className={`rounded-lg border px-2 py-1.5 text-xs tabular-nums bg-[var(--canvas)] text-[var(--ink)] ${
                            missingDate ? 'border-[var(--warn)]' : 'border-[var(--border)]'
                          }`}
                        />
                      </label>

                      <label className="flex flex-col gap-1 col-span-1">
                        <span className="text-[11px] font-medium text-[var(--ink-muted)]">Time</span>
                        <input
                          type="time"
                          value={draft.time ?? ''}
                          onChange={(e) => {
                            const val = e.target.value || null;
                            const nextUnclear = draft.unclearFields.filter((f) =>
                              f === 'time' ? !val : true
                            );
                            onUpdateDraft(draft.draftId, {
                              time: val,
                              unclearFields: nextUnclear,
                              needsClarification: nextUnclear.length > 0 && (!draft.date || !val),
                            });
                          }}
                          className={`rounded-lg border px-2 py-1.5 text-xs tabular-nums bg-[var(--canvas)] text-[var(--ink)] ${
                            missingTime ? 'border-[var(--warn)]' : 'border-[var(--border)]'
                          }`}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-[var(--ink-muted)]">Length</span>
                        <select
                          value={draft.durationMinutes}
                          onChange={(e) =>
                            onUpdateDraft(draft.draftId, {
                              durationMinutes: Number(e.target.value),
                            })
                          }
                          className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-xs text-[var(--ink)]"
                        >
                          {DURATION_OPTIONS.map((m) => (
                            <option key={m} value={m}>
                              {m} min
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-[var(--ink-muted)]">Priority</span>
                        <select
                          value={draft.priority}
                          onChange={(e) =>
                            onUpdateDraft(draft.draftId, {
                              priority: e.target.value as TaskPriority,
                            })
                          }
                          className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-xs text-[var(--ink)] capitalize"
                        >
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 col-span-2 sm:col-span-1">
                        <span className="text-[11px] font-medium text-[var(--ink-muted)]">Category</span>
                        <select
                          value={draft.category}
                          onChange={(e) =>
                            onUpdateDraft(draft.draftId, {
                              category: e.target.value as TaskCategory,
                            })
                          }
                          className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2 py-1.5 text-xs text-[var(--ink)]"
                        >
                          {TASK_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {/* Optional Assignee Field */}
                    <label className="flex items-center gap-2">
                      <span className="text-[11px] font-medium text-[var(--ink-muted)] shrink-0">
                        Assign to
                      </span>
                      <input
                        type="text"
                        value={draft.assignee ?? ''}
                        placeholder="Optional (e.g. Priya, Rahul)"
                        onChange={(e) =>
                          onUpdateDraft(draft.draftId, {
                            assignee: e.target.value || null,
                          })
                        }
                        className="flex-1 min-w-0 max-w-xs rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-1.5 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </label>

                    {/* Clarification Question if date/time is missing or ambiguous */}
                    {needsPrompt && (missingDate || missingTime) && (
                      <div className="rounded-xl border border-[var(--warn-border)] bg-[var(--warn-soft)] p-3 flex flex-col gap-2">
                        <div className="flex items-start gap-2">
                          <HelpCircle className="w-4 h-4 text-[var(--warn)] shrink-0 mt-0.5" />
                          <p className="text-xs font-medium text-[var(--warn)] leading-relaxed">
                            {draft.clarificationQuestion ??
                              (missingDate && missingTime
                                ? 'Date and time were unclear. Pick them above or choose a quick option below.'
                                : missingDate
                                  ? 'Which date should this task be scheduled for?'
                                  : 'What time should this task start?')}
                          </p>
                        </div>

                        {missingDate && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {quickDates.map((qd) => (
                              <button
                                key={qd.label}
                                type="button"
                                onClick={() =>
                                  onUpdateDraft(draft.draftId, {
                                    date: qd.value,
                                    needsClarification: !draft.time,
                                  })
                                }
                                className="min-h-[30px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--warn-border)] text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] cursor-pointer"
                              >
                                {qd.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {missingTime && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {QUICK_TIMES.map((qt) => (
                              <button
                                key={qt.label}
                                type="button"
                                onClick={() =>
                                  onUpdateDraft(draft.draftId, {
                                    time: qt.value,
                                    needsClarification: !draft.date,
                                  })
                                }
                                className="min-h-[30px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--warn-border)] text-xs font-medium text-[var(--ink)] tabular-nums hover:border-[var(--accent)] cursor-pointer"
                              >
                                {qt.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Real-time Overlap Warning */}
                    {draft.selected && conflicts.length > 0 && (
                      <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
                        <p className="text-xs text-[var(--danger)] font-medium leading-relaxed tabular-nums">
                          Overlaps with &ldquo;{conflicts[0].withTaskTitle}&rdquo; (
                          {formatTime12h(conflicts[0].overlapStart)} –{' '}
                          {formatTime12h(conflicts[0].overlapEnd)}, {conflicts[0].overlapMinutes} min)
                          {conflicts.length > 1 ? ` and ${conflicts.length - 1} more` : ''}.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm Bar */}
      {drafts.length > 0 && (
        <div className="mt-5 pt-4 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-muted)] tabular-nums">
            {conflictDraftCount > 0
              ? `${conflictDraftCount} time overlap${conflictDraftCount > 1 ? 's' : ''} detected`
              : unresolvedCount > 0
                ? `${unresolvedCount} selected ${unresolvedCount > 1 ? 'tasks need' : 'task needs'} date or time (will save as unscheduled)`
                : 'Ready to add to your planner'}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDiscard}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--border)] text-sm font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer whitespace-nowrap"
            >
              Discard
            </button>
            <button
              type="button"
              disabled={selectedDrafts.length === 0}
              onClick={onConfirmSave}
              className="min-h-[42px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {updatingTaskId
                ? 'Apply update'
                : `Save ${selectedDrafts.length} ${selectedDrafts.length === 1 ? 'task' : 'tasks'}`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
