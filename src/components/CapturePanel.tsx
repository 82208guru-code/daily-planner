import { useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  Keyboard,
  Loader2,
  Mic,
  Moon,
  Send,
  Square,
  Sun,
} from 'lucide-react';
import { formatRecordTimer, useVoiceRecorder } from '../hooks/useVoiceRecorder.ts';
import type { NotificationStatus } from '../lib/reminders.ts';
import type { ReminderSettings, UserTimeContext } from '../types/plan.ts';

type InputMode = 'voice' | 'text';

interface CapturePanelProps {
  timeContext: UserTimeContext;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onSubmitAudio: (blob: Blob, mimeType: string) => Promise<void>;
  onSubmitText: (text: string) => Promise<void>;
  reminderSettings: ReminderSettings;
  notificationStatus: NotificationStatus;
  onUpdateReminders: (next: ReminderSettings) => void;
  onRequestNotifications: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const EXAMPLE_PLANS = [
  {
    label: 'Hinglish',
    text: 'Kal subah 10 baje dentist appointment, shaam ko 6 baje Rohit ko coffee plan assign karo, aur Friday ko tax documents bhejna hai.',
  },
  {
    label: 'English',
    text: 'Assign budget review to Priya tomorrow at 2 PM for 45 minutes, and buy groceries sometime.',
  },
  {
    label: 'Hindi',
    text: 'परसों सुबह 8 बजे जिम जाना है और शाम 5 बजे मम्मी को कॉल करना है।',
  },
];

const BAR_COUNT = 24;

export function CapturePanel({
  timeContext,
  isSubmitting,
  errorMessage,
  onClearError,
  onSubmitAudio,
  onSubmitText,
  reminderSettings,
  notificationStatus,
  onUpdateReminders,
  onRequestNotifications,
  theme,
  onToggleTheme,
}: CapturePanelProps) {
  const [mode, setMode] = useState<InputMode>('voice');
  const [localError, setLocalError] = useState<string | null>(null);
  const [textInput, setTextInput] = useState('');

  const { micState, elapsedSec, levels, micSupported, start, stop } = useVoiceRecorder({
    barCount: BAR_COUNT,
    onComplete: async (blob, mimeType) => {
      await onSubmitAudio(blob, mimeType);
    },
    onError: (msg) => setLocalError(msg),
  });

  const startRecording = async () => {
    onClearError();
    setLocalError(null);
    if (!micSupported) {
      setLocalError('Voice recording is not supported in this browser. Switch to Type to enter your plans.');
      setMode('text');
      return;
    }
    await start();
  };

  const stopRecording = (cancel = false) => {
    stop(cancel);
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = textInput.trim();
    if (!cleaned || isSubmitting) return;
    onClearError();
    setLocalError(null);
    await onSubmitText(cleaned);
    setTextInput('');
  };

  const isBusy = isSubmitting || micState === 'requesting';
  const activeError = localError || errorMessage;

  return (
    <section
      aria-label="Plan capture"
      className="flex flex-col gap-5"
    >
      {/* Main Capture Surface */}
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6">
        <div className="flex flex-col gap-1 mb-5">
          <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-[var(--ink)] leading-tight">
            Speak your plans
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)] tabular-nums">
            {timeContext.dayOfWeek}, {timeContext.currentDate} · {timeContext.timeZone}
          </p>
        </div>

        {/* Mode Segmented Toggle */}
        <div
          role="tablist"
          aria-label="Input method"
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] mb-5"
        >
          <button
            role="tab"
            type="button"
            aria-selected={mode === 'voice'}
            onClick={() => {
              setMode('voice');
              setLocalError(null);
            }}
            className={`min-h-[40px] flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'voice'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Mic className="w-4 h-4" />
            <span>Speak</span>
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={mode === 'text'}
            onClick={() => {
              if (micState === 'recording') stopRecording(true);
              setMode('text');
              setLocalError(null);
            }}
            className={`min-h-[40px] flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'text'
                ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            <Keyboard className="w-4 h-4" />
            <span>Type</span>
          </button>
        </div>

        {mode === 'voice' ? (
          <div className="flex flex-col items-center text-center gap-4 py-2">
            {/* Live Audio Waveform */}
            <div
              aria-hidden="true"
              className="w-full h-12 flex items-center justify-center gap-[3px] px-2"
            >
              {levels.map((level, idx) => (
                <span
                  key={idx}
                  className={`w-[3px] rounded-full transition-all duration-75 ${
                    micState === 'recording'
                      ? 'bg-[var(--accent)]'
                      : 'bg-[var(--border-strong)]'
                  }`}
                  style={{
                    height: micState === 'recording' ? `${Math.round(level * 42)}px` : '6px',
                  }}
                />
              ))}
            </div>

            {/* Record / Stop Button */}
            <div className="relative flex items-center justify-center">
              {micState === 'recording' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[var(--danger)] animate-record-ring pointer-events-none"
                />
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={micState === 'recording' ? () => stopRecording(false) : startRecording}
                aria-label={
                  micState === 'recording'
                    ? 'Stop recording and extract tasks'
                    : 'Start voice recording'
                }
                className={`relative z-10 w-[72px] h-[72px] rounded-full flex items-center justify-center transition-transform active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  micState === 'recording'
                    ? 'bg-[var(--danger)] text-white'
                    : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
                }`}
              >
                {isBusy ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : micState === 'recording' ? (
                  <Square className="w-6 h-6 fill-current" />
                ) : (
                  <Mic className="w-7 h-7" />
                )}
              </button>
            </div>

            {/* Status Text */}
            <div className="flex flex-col items-center gap-1 min-h-[44px]">
              {micState === 'recording' ? (
                <>
                  <p className="text-sm font-semibold text-[var(--ink)] tabular-nums">
                    Recording · {formatRecordTimer(elapsedSec)}
                  </p>
                  <button
                    type="button"
                    onClick={() => stopRecording(true)}
                    className="text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] underline underline-offset-2 cursor-pointer mt-0.5"
                  >
                    Cancel recording
                  </button>
                </>
              ) : isBusy ? (
                <p className="text-sm font-medium text-[var(--ink)]">
                  {micState === 'requesting'
                    ? 'Waiting for microphone permission...'
                    : 'Transcribing and organizing tasks...'}
                </p>
              ) : (
                <>
                  <p className="text-sm font-medium text-[var(--ink)]">
                    Tap to record your schedule
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    English · Hindi · Hinglish — audio is never saved
                  </p>
                </>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleTextSubmit} className="flex flex-col gap-3">
            <label htmlFor="plan-text-input" className="sr-only">
              Type your plans in English, Hindi, or Hinglish
            </label>
            <textarea
              id="plan-text-input"
              rows={4}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={isSubmitting}
              placeholder='Try: "Kal subah 10 baje dentist, Friday 4 PM project review, aur call Mom sometime."'
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--canvas)] px-3.5 py-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] resize-y focus:outline-none focus:border-[var(--accent)]"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[var(--ink-muted)] mr-1">Try example:</span>
              {EXAMPLE_PLANS.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => {
                    setTextInput(ex.text);
                    onClearError();
                    setLocalError(null);
                  }}
                  className="text-xs font-medium px-2.5 py-1 rounded-lg bg-[var(--surface-subtle)] text-[var(--ink)] hover:bg-[var(--border)] transition-colors cursor-pointer"
                >
                  {ex.label}
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={!textInput.trim() || isSubmitting}
              className="min-h-[44px] w-full flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Organizing plan...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Organize into tasks</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Inline Error Message */}
        {activeError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3.5 flex items-start gap-2.5 text-left"
          >
            <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-xs leading-relaxed text-[var(--danger)] font-medium">
                {activeError}
              </p>
              {mode === 'voice' && (
                <button
                  type="button"
                  onClick={() => setMode('text')}
                  className="mt-1.5 text-xs font-semibold text-[var(--ink)] underline underline-offset-2 cursor-pointer"
                >
                  Switch to text input
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Reminders & Appearance Settings */}
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {reminderSettings.enabled ? (
              <Bell className="w-4 h-4 text-[var(--accent)] shrink-0" />
            ) : (
              <BellOff className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--ink)]">Reminders</p>
              <p className="text-xs text-[var(--ink-muted)] truncate">
                {notificationStatus === 'granted'
                  ? 'Browser alerts active while open'
                  : notificationStatus === 'denied'
                    ? 'In-app alerts only (browser blocked)'
                    : notificationStatus === 'unsupported'
                      ? 'In-app alerts while tab is open'
                      : 'In-app alerts ready · optional push'}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={reminderSettings.enabled}
            aria-label="Toggle reminders"
            onClick={() =>
              onUpdateReminders({ ...reminderSettings, enabled: !reminderSettings.enabled })
            }
            className={`min-h-[32px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              reminderSettings.enabled
                ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
            }`}
          >
            {reminderSettings.enabled ? 'On' : 'Off'}
          </button>
        </div>

        {reminderSettings.enabled && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center gap-1.5">
              <label htmlFor="lead-minutes" className="text-xs text-[var(--ink-muted)]">
                Alert
              </label>
              <select
                id="lead-minutes"
                value={reminderSettings.leadMinutes}
                onChange={(e) =>
                  onUpdateReminders({
                    ...reminderSettings,
                    leadMinutes: Number(e.target.value),
                  })
                }
                className="text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--canvas)] text-[var(--ink)] px-2 py-1.5 cursor-pointer"
              >
                <option value={0}>At start time</option>
                <option value={5}>5 min before</option>
                <option value={10}>10 min before</option>
                <option value={15}>15 min before</option>
              </select>
            </div>
            {notificationStatus === 'default' && (
              <button
                type="button"
                onClick={onRequestNotifications}
                className="text-xs font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Enable browser popup
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
          <span className="text-xs text-[var(--ink-muted)]">Appearance</span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[34px] px-2.5 flex items-center gap-1.5 rounded-lg bg-[var(--surface-subtle)] text-xs font-medium text-[var(--ink)] hover:bg-[var(--border)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5" />
                <span>Light mode</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" />
                <span>Dark mode</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
