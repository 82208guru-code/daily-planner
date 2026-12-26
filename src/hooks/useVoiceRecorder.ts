import { useCallback, useEffect, useRef, useState } from 'react';

export type MicState = 'idle' | 'requesting' | 'recording' | 'denied' | 'unavailable';

interface UseVoiceRecorderOptions {
  barCount?: number;
  maxSeconds?: number;
  onComplete: (blob: Blob, mimeType: string) => void | Promise<void>;
  onError?: (message: string) => void;
}

export function formatRecordTimer(seconds: number): string {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function chooseSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

/**
 * Reusable browser audio recorder with real Web Audio API amplitude levels.
 * Keeps audio strictly in memory, releases mic tracks on stop/cancel/unmount,
 * and never persists recorded audio anywhere.
 */
export function useVoiceRecorder({
  barCount = 24,
  maxSeconds = 120,
  onComplete,
  onError,
}: UseVoiceRecorderOptions) {
  const [micState, setMicState] = useState<MicState>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(barCount).fill(0.12));

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);

  const onCompleteRef = useRef(onComplete);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onCompleteRef.current = onComplete;
    onErrorRef.current = onError;
  }, [onComplete, onError]);

  const micSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const cleanupMedia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setLevels(Array(barCount).fill(0.12));
  }, [barCount]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const stop = useCallback(
    (cancel = false) => {
      cancelledRef.current = cancel;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        cleanupMedia();
        setElapsedSec(0);
        setMicState('idle');
      }
    },
    [cleanupMedia]
  );

  const start = useCallback(async () => {
    cancelledRef.current = false;

    if (!micSupported) {
      setMicState('unavailable');
      onErrorRef.current?.(
        'Voice recording is not supported in this browser. Switch to Type to enter your plans.'
      );
      return false;
    }

    setMicState('requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tickWaveform = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(dataArray);
          const nextBars: number[] = [];
          const step = Math.max(1, Math.floor(dataArray.length / barCount));
          for (let i = 0; i < barCount; i++) {
            const val = dataArray[(i * step) % dataArray.length] / 255;
            nextBars.push(Math.max(0.12, Math.min(1, val * 1.15)));
          }
          setLevels(nextBars);
          rafRef.current = requestAnimationFrame(tickWaveform);
        };
        rafRef.current = requestAnimationFrame(tickWaveform);
      }

      const preferredMime = chooseSupportedMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        cleanupMedia();
        setElapsedSec(0);
        setMicState('idle');
        onErrorRef.current?.(
          'Recording stopped unexpectedly. Please try again or switch to text input.'
        );
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        const wasCancelled = cancelledRef.current;
        cleanupMedia();
        setElapsedSec(0);
        setMicState('idle');

        if (wasCancelled) return;

        if (blob.size < 256) {
          onErrorRef.current?.(
            'Recording was too short. Hold off on stopping until you finish speaking.'
          );
          return;
        }

        void onCompleteRef.current(blob, mimeType);
      };

      recorder.start(250);
      setElapsedSec(0);
      setMicState('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          if (prev + 1 >= maxSeconds) {
            stop(false);
            return maxSeconds;
          }
          return prev + 1;
        });
      }, 1000);

      return true;
    } catch (err: unknown) {
      cleanupMedia();
      setElapsedSec(0);
      const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicState('denied');
        onErrorRef.current?.(
          'Microphone permission was blocked. Allow mic access in your browser bar, or type your plans instead.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMicState('unavailable');
        onErrorRef.current?.('No microphone detected on this device. Switch to Type to add your plans.');
      } else {
        setMicState('unavailable');
        onErrorRef.current?.('Could not access the microphone. Switch to Type to enter your plans.');
      }
      return false;
    }
  }, [barCount, cleanupMedia, maxSeconds, micSupported, stop]);

  return {
    micState,
    elapsedSec,
    levels,
    micSupported,
    start,
    stop,
  };
}
