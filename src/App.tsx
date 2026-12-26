import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CalendarRange,
  Download,
  ListTodo,
  Mic,
  X,
} from 'lucide-react';
import { CapturePanel } from './components/CapturePanel.tsx';
import { ReviewPanel } from './components/ReviewPanel.tsx';
import { ScheduleView, type InlineVoiceTarget } from './components/ScheduleView.tsx';
import { getUserTimeContext } from './lib/dateUtils.ts';
import { downloadIcsFile } from './lib/icsExport.ts';
import {
  findDueReminders,
  getNotificationStatus,
  type DueReminder,
  type NotificationStatus,
} from './lib/reminders.ts';
import {
  loadFiredReminderKeys,
  loadReminderSettings,
  loadTasks,
  loadTheme,
  saveFiredReminderKeys,
  saveReminderSettings,
  saveTasks,
  saveTheme,
} from './lib/storage.ts';
import type {
  ActiveView,
  DetectedLanguage,
  DraftTask,
  ParsePlanResponse,
  ReminderSettings,
  TaskItem,
} from './types/plan.ts';

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/** Converts an audio Blob to raw base64 in memory without storing it anywhere. */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Failed to encode audio recording.'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export function App() {
  const [tasks, setTasks] = useState<TaskItem[]>(() => loadTasks());
  const [view, setView] = useState<ActiveView>('today');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(() =>
    loadReminderSettings()
  );
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>(() =>
    getNotificationStatus()
  );
  const [activeReminder, setActiveReminder] = useState<DueReminder | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Capture / Review state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [voiceTarget, setVoiceTarget] = useState<InlineVoiceTarget>(null);
  const [pendingReview, setPendingReview] = useState<{
    transcript: string;
    detectedLanguage: DetectedLanguage;
    drafts: DraftTask[];
    updatingTaskId?: string | null;
    updatingTaskTitle?: string | null;
  } | null>(null);

  // Keep fresh local date/time context (refreshes every minute so midnight rollover works).
  const [timeContext, setTimeContext] = useState(() => getUserTimeContext());
  const firedRemindersRef = useRef<Set<string>>(loadFiredReminderKeys());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    saveTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    saveReminderSettings(reminderSettings);
  }, [reminderSettings]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeContext(getUserTimeContext());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Live reminder polling while app tab stays open.
  useEffect(() => {
    if (!reminderSettings.enabled) return;

    const check = () => {
      const due = findDueReminders(
        tasks,
        Date.now(),
        reminderSettings.leadMinutes,
        firedRemindersRef.current
      );
      if (due.length === 0) return;

      for (const item of due) {
        firedRemindersRef.current.add(item.key);
        setActiveReminder(item);

        if (getNotificationStatus() === 'granted') {
          try {
            new Notification(item.task.title, {
              body: item.message,
              tag: item.key,
            });
          } catch {
            // Fall back silently to the in-app banner already shown.
          }
        }
      }
      saveFiredReminderKeys(firedRemindersRef.current);
    };

    check();
    const interval = window.setInterval(check, 15_000);
    return () => window.clearInterval(interval);
  }, [tasks, reminderSettings]);

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationStatus('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotificationStatus(result);
      if (result === 'granted') {
        showToast('Browser notifications enabled while SayPlan is open.');
      } else if (result === 'denied') {
        showToast('Browser notifications blocked. In-app reminders stay active.');
      }
    } catch {
      showToast('In-app reminders will appear while the app is open.');
    }
  };

  const applyParsedResult = useCallback(
    (result: ParsePlanResponse, updatingTask?: TaskItem | null) => {
      const drafts: DraftTask[] = result.tasks.map((t) => ({
        draftId: generateId('draft'),
        selected: true,
        title: t.title,
        date: t.date,
        time: t.time,
        durationMinutes: t.durationMinutes,
        priority: t.priority,
        category: t.category,
        assignee: t.assignee ?? null,
        needsClarification: t.needsClarification,
        unclearFields: t.unclearFields,
        clarificationQuestion: t.clarificationQuestion,
      }));

      setPendingReview({
        transcript: result.transcript,
        detectedLanguage: result.detectedLanguage,
        drafts,
        updatingTaskId: updatingTask?.id ?? null,
        updatingTaskTitle: updatingTask?.title ?? null,
      });

      // On mobile, bring the user directly to the review & schedule view.
      setView((prev) => (prev === 'capture' ? 'today' : prev));
    },
    []
  );

  const sendToServer = useCallback(
    async (payload: Record<string, unknown>, updatingTask?: TaskItem | null) => {
      const freshCtx = getUserTimeContext();
      setTimeContext(freshCtx);
      setIsSubmitting(true);
      setParseError(null);

      try {
        const res = await fetch('/api/parse-plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            ...freshCtx,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg =
            typeof data?.error === 'string'
              ? data.error
              : 'Could not organize your plan. Please try again.';
          setParseError(msg);
          return;
        }

        applyParsedResult(data as ParsePlanResponse, updatingTask);
      } catch {
        setParseError('Network error reaching the server. Check your connection and try again.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [applyParsedResult]
  );

  const handleSubmitAudio = useCallback(
    async (blob: Blob, mimeType: string) => {
      try {
        const audioBase64 = await blobToBase64(blob);
        await sendToServer({ audioBase64, mimeType });
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Unable to encode voice recording.');
      }
    },
    [sendToServer]
  );

  const handleInlineVoiceRecorded = useCallback(
    async (blob: Blob, mimeType: string, target: Exclude<InlineVoiceTarget, null>) => {
      try {
        const audioBase64 = await blobToBase64(blob);
        if (target.kind === 'task') {
          await sendToServer(
            {
              audioBase64,
              mimeType,
              targetTask: {
                id: target.task.id,
                title: target.task.title,
                date: target.task.date,
                time: target.task.time,
                durationMinutes: target.task.durationMinutes,
                priority: target.task.priority,
                category: target.task.category,
                assignee: target.task.assignee ?? null,
              },
            },
            target.task
          );
        } else {
          await sendToServer({
            audioBase64,
            mimeType,
            targetDate: target.date,
          });
        }
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Unable to encode voice recording.');
      }
    },
    [sendToServer]
  );

  const handleSubmitText = useCallback(
    async (text: string) => {
      await sendToServer({ text });
    },
    [sendToServer]
  );

  const handleUpdateDraft = (draftId: string, patch: Partial<DraftTask>) => {
    setPendingReview((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        drafts: prev.drafts.map((d) => (d.draftId === draftId ? { ...d, ...patch } : d)),
      };
    });
  };

  const handleRemoveDraft = (draftId: string) => {
    setPendingReview((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        drafts: prev.drafts.filter((d) => d.draftId !== draftId),
      };
    });
  };

  const handleConfirmSave = () => {
    if (!pendingReview) return;
    const toSave = pendingReview.drafts.filter((d) => d.selected && d.title.trim());
    if (toSave.length === 0) return;

    if (pendingReview.updatingTaskId) {
      const updated = toSave[0];
      setTasks((prev) =>
        prev.map((t) =>
          t.id === pendingReview.updatingTaskId
            ? {
                ...t,
                title: updated.title.trim(),
                date: updated.date,
                time: updated.time,
                durationMinutes: updated.durationMinutes,
                priority: updated.priority,
                category: updated.category,
                assignee: updated.assignee?.trim() || null,
              }
            : t
        )
      );
      setPendingReview(null);
      showToast(`Updated "${updated.title.trim()}".`);
      return;
    }

    const nowIso = new Date().toISOString();
    const newItems: TaskItem[] = toSave.map((d) => ({
      id: generateId('task'),
      title: d.title.trim(),
      date: d.date,
      time: d.time,
      durationMinutes: d.durationMinutes,
      priority: d.priority,
      category: d.category,
      assignee: d.assignee?.trim() || null,
      done: false,
      createdAt: nowIso,
    }));

    setTasks((prev) => [...newItems, ...prev]);
    setPendingReview(null);
    showToast(`Saved ${newItems.length} ${newItems.length === 1 ? 'task' : 'tasks'}.`);
  };

  const handleToggleDone = (id: string) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const handleUpdateTask = (id: string, patch: Partial<TaskItem>) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    showToast('Task deleted.');
  };

  const handleAddManual = (input: Omit<TaskItem, 'id' | 'createdAt' | 'done'>) => {
    const newItem: TaskItem = {
      ...input,
      id: generateId('task'),
      done: false,
      createdAt: new Date().toISOString(),
    };
    setTasks((prev) => [newItem, ...prev]);
    showToast('Task added.');
  };

  const handleClearCompleted = () => {
    setTasks((prev) => prev.filter((t) => !t.done));
    showToast('Cleared completed tasks.');
  };

  const scheduledCount = useMemo(() => tasks.filter((t) => t.date !== null).length, [tasks]);

  const handleExportAll = () => {
    const count = downloadIcsFile(tasks, `sayplan-${timeContext.currentDate}.ics`, {
      timeZone: timeContext.timeZone,
      leadMinutes: reminderSettings.leadMinutes,
      calendarName: 'SayPlan Schedule',
    });
    if (count === 0) {
      showToast('Add a date to at least one task before exporting .ics.');
    } else {
      showToast(`Exported ${count} ${count === 1 ? 'task' : 'tasks'} to .ics.`);
    }
  };

  const handleExportSingle = (task: TaskItem) => {
    const slug = task.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32);
    const count = downloadIcsFile([task], `${slug || 'task'}.ics`, {
      timeZone: timeContext.timeZone,
      leadMinutes: reminderSettings.leadMinutes,
      calendarName: 'SayPlan Task',
    });
    if (count > 0) showToast(`Exported "${task.title}" to .ics.`);
  };

  const desktopNavItems: Array<{ id: Exclude<ActiveView, 'capture'>; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'week', label: 'Week' },
    { id: 'all', label: 'All Tasks' },
  ];

  const scheduleView: Exclude<ActiveView, 'capture'> = view === 'capture' ? 'today' : view;

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--canvas)] text-[var(--ink)]">
      {/* Strict 3-zone, single-row Top Bar (<= 56px) */}
      <header className="sticky top-0 z-30 h-14 bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--border)]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <a
            href="#today"
            onClick={(e) => {
              e.preventDefault();
              setView('today');
            }}
            className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[var(--ink)] whitespace-nowrap shrink-0"
          >
            SayPlan
          </a>

          {/* Zone 2: Clean single-line text navigation links */}
          <nav
            aria-label="Primary views"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {desktopNavItems.map((item) => {
              const active = scheduleView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'text-[var(--ink)] border-[var(--accent)]'
                      : 'text-[var(--ink-muted)] border-transparent hover:text-[var(--ink)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleExportAll}
              disabled={scheduledCount === 0}
              className="min-h-[36px] px-3.5 rounded-lg bg-[var(--ink)] text-[var(--surface)] hover:opacity-90 text-xs font-semibold flex items-center gap-1.5 transition-opacity whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .ics</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-24 md:pb-12">
        {/* In-App Reminder Alert Banner (works even if browser popups are blocked) */}
        {activeReminder && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 flex items-center justify-between gap-3 animate-subtle-rise"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--ink)] truncate">
                  {activeReminder.task.title}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">{activeReminder.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveReminder(null)}
              aria-label="Dismiss reminder"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--ink)] hover:bg-[var(--surface)]/60 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {parseError && view !== 'capture' && (
          <div
            role="alert"
            className="lg:hidden mb-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 flex items-start justify-between gap-3 animate-subtle-rise"
          >
            <p className="text-xs font-medium text-[var(--danger)] leading-relaxed">{parseError}</p>
            <button
              type="button"
              onClick={() => setParseError(null)}
              aria-label="Dismiss error"
              className="text-[var(--danger)] p-1 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-6 lg:gap-8 items-start">
          {/* Capture Column: always visible on desktop, focused tab on mobile */}
          <div
            className={`lg:sticky lg:top-[76px] ${
              view === 'capture' ? 'block' : 'hidden lg:block'
            }`}
          >
            <CapturePanel
              timeContext={timeContext}
              isSubmitting={isSubmitting}
              errorMessage={parseError}
              onClearError={() => setParseError(null)}
              onSubmitAudio={handleSubmitAudio}
              onSubmitText={handleSubmitText}
              reminderSettings={reminderSettings}
              notificationStatus={notificationStatus}
              onUpdateReminders={setReminderSettings}
              onRequestNotifications={handleRequestNotifications}
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            />
          </div>

          {/* Schedule & Review Column */}
          <div
            className={`flex flex-col gap-6 min-w-0 ${
              view === 'capture' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            {pendingReview && (
              <ReviewPanel
                transcript={pendingReview.transcript}
                detectedLanguage={pendingReview.detectedLanguage}
                drafts={pendingReview.drafts}
                existingTasks={tasks}
                todayDate={timeContext.currentDate}
                updatingTaskId={pendingReview.updatingTaskId}
                updatingTaskTitle={pendingReview.updatingTaskTitle}
                onUpdateDraft={handleUpdateDraft}
                onRemoveDraft={handleRemoveDraft}
                onConfirmSave={handleConfirmSave}
                onDiscard={() => setPendingReview(null)}
              />
            )}

            <ScheduleView
              view={scheduleView}
              tasks={tasks}
              todayDate={timeContext.currentDate}
              isSubmitting={isSubmitting}
              voiceTarget={voiceTarget}
              onStartVoiceForDate={(date) => setVoiceTarget({ kind: 'date', date })}
              onStartVoiceForTask={(task) => setVoiceTarget({ kind: 'task', task })}
              onCloseVoiceTarget={() => setVoiceTarget(null)}
              onInlineVoiceRecorded={handleInlineVoiceRecorded}
              onToggleDone={handleToggleDone}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
              onAddManual={handleAddManual}
              onExportSingle={handleExportSingle}
              onClearCompleted={handleClearCompleted}
              onJumpToCapture={() => setView('capture')}
            />
          </div>
        </div>
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-[var(--border)] py-5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between text-xs text-[var(--ink-muted)]">
          <span>SayPlan · Voice-to-task planner</span>
          <span>Tasks saved in browser · Audio is never stored</span>
        </div>
      </footer>

      {/* Mobile Compact Bottom Tab Bar (combined with header stays <= 15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--border)] pb-safe"
      >
        <div className="grid grid-cols-4 h-14 items-center">
          {(
            [
              { id: 'today', label: 'Today', icon: CalendarDays },
              { id: 'week', label: 'Week', icon: CalendarRange },
              { id: 'capture', label: 'Record', icon: Mic },
              { id: 'all', label: 'All', icon: ListTodo },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'
                }`}
              >
                <Icon className="w-[20px] h-[20px]" />
                <span className="text-[10.5px] font-medium leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[var(--ink)] text-[var(--surface)] text-xs font-medium shadow-lg whitespace-nowrap animate-subtle-rise"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
