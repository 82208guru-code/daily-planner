import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, Mic, Square, X } from 'lucide-react';
import { formatRecordTimer, useVoiceRecorder } from '../hooks/useVoiceRecorder.ts';

interface InlineVoiceAssignBarProps {
  label: string;
  hint: string;
  isSubmitting: boolean;
  onRecorded: (blob: Blob, mimeType: string) => Promise<void>;
  onClose: () => void;
  onFallbackToText?: () => void;
}

const BAR_COUNT = 18;

/**
 * Compact inline voice recorder strip used when assigning a plan to a specific
 * date or updating an existing task directly from Today, Week, or All views.
 */
export function InlineVoiceAssignBar({
  label,
  hint,
  isSubmitting,
  onRecorded,
  onClose,
  onFallbackToText,
}: InlineVoiceAssignBarProps) {
  const [error, setError] = useState<string | null>(null);
  const autoStartedRef = useRef(false);

  const { micState, elapsedSec, levels, start, stop } = useVoiceRecorder({
    barCount: BAR_COUNT,
    onComplete: async (blob, mimeType) => {
      await onRecorded(blob, mimeType);
      onClose();
    },
    onError: (msg) => setError(msg),
  });

  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    void start();
  }, [start]);

  const handleCancel = () => {
    stop(true);
    onClose();
  };

  return (
    <div
      role="region"
      aria-label={label}
      className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] p-3.5 sm:p-4 mb-4 animate-subtle-rise"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            disabled={isSubmitting || micState === 'requesting'}
            onClick={() => {
              if (micState === 'recording') {
                stop(false);
              } else {
                setError(null);
                void start();
              }
            }}
            aria-label={micState === 'recording' ? 'Stop and assign plan' : 'Start recording'}
            className={`relative w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 disabled:opacity-60 ${
              micState === 'recording'
                ? 'bg-[var(--danger)] text-white'
                : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
            }`}
          >
            {isSubmitting || micState === 'requesting' ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : micState === 'recording' ? (
              <Square className="w-4 h-4 fill-current" />
            ) : (
              <Mic className="w-5 h-5" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-[var(--ink)] truncate">{label}</p>
              {micState === 'recording' && (
                <span className="text-xs font-mono font-medium text-[var(--danger)] tabular-nums shrink-0">
                  {formatRecordTimer(elapsedSec)}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--ink-muted)] truncate mt-0.5">
              {isSubmitting
                ? 'Applying your voice plan...'
                : micState === 'requesting'
                  ? 'Requesting microphone permission...'
                  : hint}
            </p>
          </div>
        </div>

        {/* Live Audio Bars */}
        {micState === 'recording' && (
          <div aria-hidden="true" className="hidden sm:flex items-center gap-[2.5px] h-7 px-1 shrink-0">
            {levels.map((lvl, idx) => (
              <span
                key={idx}
                className="w-[2.5px] rounded-full bg-[var(--accent)] transition-all duration-75"
                style={{ height: `${Math.round(lvl * 26)}px` }}
              />
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {micState === 'recording' && (
            <button
              type="button"
              onClick={() => stop(false)}
              className="min-h-[38px] px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Stop &amp; assign
            </button>
          )}
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cancel voice assignment"
            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface)]/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-2 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
          <div className="text-xs text-[var(--danger)] font-medium">
            <p>{error}</p>
            {onFallbackToText && (
              <button
                type="button"
                onClick={() => {
                  handleCancel();
                  onFallbackToText();
                }}
                className="mt-1 underline underline-offset-2 text-[var(--ink)] font-semibold cursor-pointer"
              >
                Type your plan instead
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
