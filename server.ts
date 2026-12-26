import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { isValidDateStr, isValidTimeStr, isValidTimeZone } from './src/lib/dateUtils.ts';
import {
  TASK_CATEGORIES,
  type DetectedLanguage,
  type ParsePlanResponse,
  type TargetTaskContext,
  type TaskCategory,
  type TaskPriority,
  type UnclearField,
} from './src/types/plan.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Maximum decoded audio payload accepted (8 MB). Audio is processed strictly in
// memory, forwarded to Gemini with store: false, and never written to disk.
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_CHARS = 4000;

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/m4a',
  'audio/x-m4a',
  'audio/flac',
]);

const VALID_PRIORITIES = new Set<TaskPriority>(['high', 'medium', 'low']);
const VALID_CATEGORIES = new Set<TaskCategory>(TASK_CATEGORIES);
const VALID_LANGUAGES = new Set<DetectedLanguage>(['English', 'Hindi', 'Hinglish', 'Unknown']);
const VALID_UNCLEAR = new Set<UnclearField>(['date', 'time']);

const BASE64_RE = /^[A-Za-z0-9+/=]+$/;

interface SanitizedPlanRequest {
  mode: 'audio' | 'text';
  audioBase64?: string;
  mimeType?: string;
  text?: string;
  currentDate: string;
  currentTime: string;
  dayOfWeek: string;
  timeZone: string;
  targetDate?: string | null;
  targetTask?: TargetTaskContext | null;
}

function sanitizeTargetTask(value: unknown): TargetTaskContext | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const t = value as Record<string, unknown>;
  const id = typeof t.id === 'string' ? t.id.trim().slice(0, 64) : '';
  const title = typeof t.title === 'string' ? t.title.trim().slice(0, 140) : '';
  if (!id || !title) return null;
  const date = typeof t.date === 'string' && isValidDateStr(t.date) ? t.date.trim() : null;
  const time = typeof t.time === 'string' && isValidTimeStr(t.time) ? t.time.trim() : null;
  const durationMinutes =
    typeof t.durationMinutes === 'number' && Number.isFinite(t.durationMinutes)
      ? Math.min(480, Math.max(10, Math.round(t.durationMinutes)))
      : 30;
  const priorityCandidate =
    typeof t.priority === 'string' ? t.priority.trim().toLowerCase() : 'medium';
  const priority: TaskPriority = VALID_PRIORITIES.has(priorityCandidate as TaskPriority)
    ? (priorityCandidate as TaskPriority)
    : 'medium';
  const categoryCandidate = typeof t.category === 'string' ? t.category.trim() : 'Other';
  const matchedCategory = TASK_CATEGORIES.find(
    (c) => c.toLowerCase() === categoryCandidate.toLowerCase()
  );
  const category: TaskCategory =
    matchedCategory && VALID_CATEGORIES.has(matchedCategory) ? matchedCategory : 'Other';
  const assignee =
    typeof t.assignee === 'string' && t.assignee.trim()
      ? t.assignee.trim().slice(0, 60)
      : null;

  return { id, title, date, time, durationMinutes, priority, category, assignee };
}

function normalizeAudioMimeType(raw: string): string {
  const base = raw.split(';')[0]?.trim().toLowerCase() ?? '';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  return base;
}

function estimateBase64Bytes(b64: string): number {
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function sanitizePlanRequest(body: unknown): { data?: SanitizedPlanRequest; error?: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Expected a JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const currentDate = typeof record.currentDate === 'string' ? record.currentDate.trim() : '';
  const currentTime = typeof record.currentTime === 'string' ? record.currentTime.trim() : '';
  const dayOfWeek =
    typeof record.dayOfWeek === 'string' ? record.dayOfWeek.trim().slice(0, 20) : '';
  const timeZone =
    typeof record.timeZone === 'string' && isValidTimeZone(record.timeZone)
      ? record.timeZone.trim()
      : 'UTC';

  if (!isValidDateStr(currentDate)) {
    return { error: 'A valid currentDate (YYYY-MM-DD) is required.' };
  }
  if (!isValidTimeStr(currentTime)) {
    return { error: 'A valid currentTime (HH:mm) is required.' };
  }

  const hasAudio = typeof record.audioBase64 === 'string' && record.audioBase64.trim().length > 0;
  const hasText = typeof record.text === 'string' && record.text.trim().length > 0;

  const targetDate =
    typeof record.targetDate === 'string' && isValidDateStr(record.targetDate)
      ? record.targetDate.trim()
      : null;
  const targetTask = sanitizeTargetTask(record.targetTask);

  if (!hasAudio && !hasText) {
    return { error: 'Provide either a voice recording or typed plan text.' };
  }

  if (hasAudio) {
    const rawMime = typeof record.mimeType === 'string' ? record.mimeType : '';
    const baseMime = rawMime.split(';')[0]?.trim().toLowerCase() ?? '';
    if (!ALLOWED_AUDIO_MIME_TYPES.has(baseMime)) {
      return {
        error: `Unsupported audio format "${baseMime || 'unknown'}". Try recording again or use text input.`,
      };
    }

    const cleanedB64 = (record.audioBase64 as string).replace(/\s+/g, '');
    if (!BASE64_RE.test(cleanedB64)) {
      return { error: 'Malformed audio payload. Please record again.' };
    }

    const decodedBytes = estimateBase64Bytes(cleanedB64);
    if (decodedBytes < 128) {
      return { error: 'Recording is too short or empty. Please speak your plan and try again.' };
    }
    if (decodedBytes > MAX_AUDIO_BYTES) {
      return { error: 'Recording exceeds the 8 MB limit. Try a shorter voice note (under ~2 minutes).' };
    }

    return {
      data: {
        mode: 'audio',
        audioBase64: cleanedB64,
        mimeType: normalizeAudioMimeType(rawMime),
        currentDate,
        currentTime,
        dayOfWeek: dayOfWeek || 'Unknown',
        timeZone,
        targetDate,
        targetTask,
      },
    };
  }

  const text = (record.text as string).trim();
  if (text.length > MAX_TEXT_CHARS) {
    return { error: `Text input is too long (maximum ${MAX_TEXT_CHARS} characters).` };
  }

  return {
    data: {
      mode: 'text',
      text,
      currentDate,
      currentTime,
      dayOfWeek: dayOfWeek || 'Unknown',
      timeZone,
      targetDate,
      targetTask,
    },
  };
}

/** Validates and normalizes the JSON returned by Gemini so clients always receive strict types. */
function normalizeModelOutput(raw: unknown): ParsePlanResponse | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const transcript = typeof obj.transcript === 'string' ? obj.transcript.trim() : '';
  const langCandidate =
    typeof obj.detectedLanguage === 'string' ? obj.detectedLanguage.trim() : 'Unknown';
  const detectedLanguage: DetectedLanguage = VALID_LANGUAGES.has(langCandidate as DetectedLanguage)
    ? (langCandidate as DetectedLanguage)
    : 'Unknown';

  if (!Array.isArray(obj.tasks)) return null;

  const tasks: ParsePlanResponse['tasks'] = [];
  for (const item of obj.tasks) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const t = item as Record<string, unknown>;

    const title = typeof t.title === 'string' ? t.title.trim().slice(0, 140) : '';
    if (!title) continue;

    const date = typeof t.date === 'string' && isValidDateStr(t.date) ? t.date.trim() : null;
    const time = typeof t.time === 'string' && isValidTimeStr(t.time) ? t.time.trim() : null;

    const rawDuration =
      typeof t.durationMinutes === 'number' && Number.isFinite(t.durationMinutes)
        ? Math.round(t.durationMinutes)
        : 30;
    const durationMinutes = Math.min(480, Math.max(10, rawDuration));

    const priorityCandidate =
      typeof t.priority === 'string' ? t.priority.trim().toLowerCase() : 'medium';
    const priority: TaskPriority = VALID_PRIORITIES.has(priorityCandidate as TaskPriority)
      ? (priorityCandidate as TaskPriority)
      : 'medium';

    const categoryCandidate = typeof t.category === 'string' ? t.category.trim() : 'Other';
    const matchedCategory = TASK_CATEGORIES.find(
      (c) => c.toLowerCase() === categoryCandidate.toLowerCase()
    );
    const category: TaskCategory =
      matchedCategory && VALID_CATEGORIES.has(matchedCategory) ? matchedCategory : 'Other';

    const unclearFieldsSet = new Set<UnclearField>();
    if (Array.isArray(t.unclearFields)) {
      for (const f of t.unclearFields) {
        if (typeof f === 'string' && VALID_UNCLEAR.has(f as UnclearField)) {
          unclearFieldsSet.add(f as UnclearField);
        }
      }
    }

    // Ensure missing date/time always surface as unclear fields with a prompt.
    if (date === null) unclearFieldsSet.add('date');
    if (time === null) unclearFieldsSet.add('time');
    const unclearFields = Array.from(unclearFieldsSet);

    const needsClarification = Boolean(t.needsClarification) || unclearFields.length > 0;
    let clarificationQuestion =
      typeof t.clarificationQuestion === 'string' && t.clarificationQuestion.trim()
        ? t.clarificationQuestion.trim().slice(0, 220)
        : null;

    if (needsClarification && !clarificationQuestion) {
      if (date === null && time === null) {
        clarificationQuestion = 'When should this task be scheduled (date and time)?';
      } else if (date === null) {
        clarificationQuestion = 'Which date should this task be scheduled for?';
      } else if (time === null) {
        clarificationQuestion = 'What time should this task start?';
      }
    }

    const assignee =
      typeof t.assignee === 'string' && t.assignee.trim()
        ? t.assignee.trim().slice(0, 60)
        : null;

    tasks.push({
      title,
      date,
      time,
      durationMinutes,
      priority,
      category,
      assignee,
      needsClarification,
      unclearFields,
      clarificationQuestion: needsClarification ? clarificationQuestion : null,
    });
  }

  return { transcript, detectedLanguage, tasks };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildSystemInstruction(ctx: SanitizedPlanRequest): string {
  return [
    'You are SayPlan, a multilingual voice-to-task planner supporting English, Hindi (Devanagari), and Hinglish (Romanized Hindi mixed with English).',
    `User local context RIGHT NOW: Date = ${ctx.currentDate} (${ctx.dayOfWeek}), Time = ${ctx.currentTime}, TimeZone = ${ctx.timeZone}.`,
    '',
    'Your job:',
    '1. If audio is provided, transcribe exactly what the user said in its original language/script (use Devanagari for pure Hindi, Latin/Roman script for English or Hinglish). If text is provided, echo the cleaned user input as transcript.',
    '2. Set detectedLanguage to one of: "English", "Hindi", "Hinglish", or "Unknown".',
    '3. Extract every actionable task mentioned by the user into the `tasks` array with concise, clear English or matching-language titles (prefer crisp, natural titles that preserve names/intent).',
    '4. Resolve relative dates accurately using the user local context above:',
    '   - "today" / "aaj" / "आज" / "tonight" -> currentDate',
    '   - "tomorrow" / "kal" / "कल" (in future planning context) -> currentDate + 1 day',
    '   - "day after tomorrow" / "parso" / "परसों" -> currentDate + 2 days',
    '   - Weekday names ("Friday", "shukravar", "Monday", "somvar") -> next upcoming occurrence from currentDate (if today matches and user does not say "today", prefer next week unless clearly referring to later today).',
    '   - Output `date` as strict YYYY-MM-DD or null.',
    '   - Output `time` as strict 24-hour HH:mm or null.',
    '5. CRITICAL — ASK INSTEAD OF GUESSING:',
    '   - Never invent a specific clock time for vague words like "subah", "morning", "dopahar", "afternoon", "shaam", "evening", "raat", "sometime", "later", or missing times.',
    '   - Never invent a date for vague phrases like "next week", "sometime soon", or when no date is given.',
    '   - If AM vs PM is genuinely ambiguous (e.g., "at 7" with no subah/shaam/AM/PM clue when both could apply), set `time` to null and ask.',
    '   - Whenever `date` or `time` is null or ambiguous, set `needsClarification` to true, list the unclear fields in `unclearFields` ("date" and/or "time"), and write one short, helpful `clarificationQuestion` (e.g. "Which date should I put this on?" or "What exact time in the evening?").',
    '6. Set `durationMinutes` from explicit mention (e.g. "1 hour" -> 60, "45 min" -> 45, "2 ghante" -> 120); otherwise default to 30.',
    '7. Infer `priority` ("high", "medium", "low") from urgency words ("urgent", "zaroori", "ASAP", "important", "deadline" -> high; routine chores -> medium; optional/casual -> low).',
    `8. Choose the single best \`category\` from: ${TASK_CATEGORIES.join(', ')}.`,
    '9. Extract `assignee` (person name) ONLY when the user explicitly assigns or delegates the task to someone (e.g. "assign to Rahul", "Priya ko assign karo", "for Aman"). Otherwise return null.',
    ...(ctx.targetTask
      ? [
          '',
          `VOICE-ASSIGN MODE: The user is updating/assigning THIS EXISTING task:`,
          JSON.stringify(ctx.targetTask),
          '- Return exactly ONE task in `tasks` representing the updated version of this existing task.',
          '- Keep its existing `title`, `date`, `time`, `durationMinutes`, `priority`, `category`, and `assignee` UNLESS the user clearly changes or assigns a new value in their recording.',
          '- Do NOT discard existing fields if the user only says e.g. "tomorrow 10 AM" or "assign to Priya".',
          '- If the user mentions an ambiguous time/date for this update, set that field to null and ask in `clarificationQuestion`.',
        ]
      : ctx.targetDate
        ? [
            '',
            `DEFAULT DATE CONTEXT: The user tapped Record specifically on calendar date ${ctx.targetDate}. If they do not state another date/day word (like "tomorrow", "kal", or "Friday"), use ${ctx.targetDate} as the task date.`,
          ]
        : []),
    '10. If the recording is silent or contains no actionable plans, return an empty `tasks` array and transcribe whatever was heard (or empty string if silence).',
    '11. Respond strictly in JSON matching the schema.',
  ].join('\n');
}

const PLAN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    transcript: {
      type: 'string',
      description: 'Exact transcript of spoken audio or normalized user text.',
    },
    detectedLanguage: {
      type: 'string',
      enum: ['English', 'Hindi', 'Hinglish', 'Unknown'],
    },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Concise actionable task title.' },
          date: {
            type: ['string', 'null'],
            description: 'Resolved calendar date in YYYY-MM-DD format, or null if unclear/missing.',
          },
          time: {
            type: ['string', 'null'],
            description: 'Resolved start time in 24-hour HH:mm format, or null if unclear/missing.',
          },
          durationMinutes: {
            type: 'integer',
            description: 'Duration in minutes (default 30 when unspecified).',
          },
          priority: {
            type: 'string',
            enum: ['high', 'medium', 'low'],
          },
          category: {
            type: 'string',
            enum: TASK_CATEGORIES,
          },
          assignee: {
            type: ['string', 'null'],
            description: 'Person the task is assigned/delegated to, or null if unassigned.',
          },
          needsClarification: {
            type: 'boolean',
            description: 'True when date or time is missing, vague, or ambiguous.',
          },
          unclearFields: {
            type: 'array',
            items: { type: 'string', enum: ['date', 'time'] },
          },
          clarificationQuestion: {
            type: ['string', 'null'],
            description: 'Short question asking the user to clarify missing/ambiguous date or time.',
          },
        },
        required: [
          'title',
          'date',
          'time',
          'durationMinutes',
          'priority',
          'category',
          'assignee',
          'needsClarification',
          'unclearFields',
          'clarificationQuestion',
        ],
      },
    },
  },
  required: ['transcript', 'detectedLanguage', 'tasks'],
};

async function startServer() {
  const app = express();

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'sayplan' });
  });

  // Allow larger JSON bodies only on /api/parse-plan for base64-encoded voice clips.
  app.post('/api/parse-plan', express.json({ limit: '12mb' }), async (req: Request, res: Response) => {
    const { data, error } = sanitizePlanRequest(req.body);
    if (error || !data) {
      res.status(400).json({ error: error ?? 'Invalid plan request.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Voice and text parsing require a server-side GEMINI_API_KEY. Configure it in Settings > Secrets and try again.',
      });
      return;
    }

    const systemInstruction = buildSystemInstruction(data);
    const input =
      data.mode === 'audio'
        ? [
            {
              type: 'audio' as const,
              mime_type: data.mimeType!,
              data: data.audioBase64!,
            },
            {
              type: 'text' as const,
              text: 'Transcribe this audio (English, Hindi, or Hinglish) and extract all planned tasks as strict JSON following the instructions.',
            },
          ]
        : data.text!;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false, // Never retain user voice audio on the server.
        system_instruction: systemInstruction,
        input,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: PLAN_RESPONSE_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Gemini returned invalid JSON. Please try again.' });
        return;
      }

      const normalized = normalizeModelOutput(parsedJson);
      if (!normalized) {
        res.status(502).json({ error: 'Could not extract a valid task structure from the response.' });
        return;
      }

      res.json(normalized);
    } catch (err: unknown) {
      const status =
        err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
          ? err.status
          : 500;
      const message =
        err instanceof Error ? err.message : 'Unable to parse your plan right now.';

      if (status === 400 && /api[_ ]?key/i.test(message)) {
        res.status(400).json({
          error: 'Check your GEMINI_API_KEY configuration in Settings > Secrets and try again.',
        });
        return;
      }
      if (status === 401 || status === 403) {
        res.status(status).json({
          error: 'Access denied by Gemini API. Check your GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: 'Rate limit reached. Please wait a moment and try again.',
        });
        return;
      }
      res.status(502).json({
        error: `Could not process your plan: ${message}`,
      });
    }
  });

  // Strict cap for any other API route.
  app.use('/api', express.json({ limit: '16kb' }));

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SayPlan server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SayPlan server:', err);
  process.exit(1);
});
