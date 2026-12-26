# SayPlan

Speak your plans in **English, Hindi, or Hinglish** and get a clean, conflict-checked daily and weekly task list.

SayPlan is a full-stack web application built with **React + TypeScript** on the frontend and **Node.js + Express** on the backend, powered by the **Gemini API** (`@google/genai` Interactions API) strictly on the server side.

## Features

- **Voice & Text Capture (Multilingual)**: Record directly in the browser using `MediaRecorder` with a live audio waveform, or switch to text input as a fallback when a microphone is unavailable or blocked. Supports English, Hindi (Devanagari), and Hinglish.
- **Strict JSON Task Extraction**: Sends audio (in memory, never stored) and the user's current local date, time, weekday, and IANA timezone to Gemini server-side. Returns strict JSON with `title`, `date`, `time`, `durationMinutes`, `priority`, and `category`.
- **Smart Relative Date Resolution**: Resolves phrases like `"tomorrow"`, `"Friday"`, `"aaj"`, `"kal"`, `"parso"`, `"somvar"`, etc. against the caller's local calendar and timezone.
- **Ask Instead of Guessing**: If a date or time is missing or vague (e.g., `"sometime"`, `"shaam ko"` without a clock time, or ambiguous AM/PM), SayPlan asks a short clarifying question with quick-pick options instead of inventing a slot.
- **Review Before Saving**: Shows the transcript alongside editable task drafts so users can adjust titles, dates, times, priorities, categories, or exclude items before saving.
- **Own Overlap Detection (`src/lib/conflictDetection.ts`)**: Pure, well-commented interval sweep-line module detects overlapping tasks both during review (draft vs. saved and draft vs. draft) and across Today, Week, and All views. Back-to-back tasks never falsely collide.
- **Today, Week & All Views**: Filterable 7-day planner strip, unscheduled inbox, search, mark-as-done toggle, inline task editing, and deletion.
- **Browser Reminders & `.ics` Export**: Polls active tasks while the app is open (with Web Notification API popups + an in-app alert banner fallback) and exports single tasks or your entire schedule as an RFC 5545 `.ics` calendar file with `VALARM` reminders.
- **Local Privacy**: Tasks are saved solely in browser `localStorage`. Audio is never saved to disk, database, or server logs (`store: false` on Gemini requests).
- **Mobile-First Design**: Ergonomic bottom tab navigation and `>= 44px` touch targets on mobile, expanding cleanly into a two-column desktop workspace with optional light/dark theme.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (React + TypeScript)"]
    Mic["MediaRecorder + AnalyserNode\n(or Text Fallback)"]
    Review["Review & Edit Drafts\n(Clarifying Questions)"]
    Conflict["Conflict Detection\nsrc/lib/conflictDetection.ts"]
    Store["localStorage\n(Tasks & Settings)"]
    Remind["Reminders & .ics Export\n(Notification API / RFC 5545)"]
  end

  subgraph Server["Node.js + Express (server.ts)"]
    API["POST /api/parse-plan\n(Validation & Size Caps)"]
  end

  subgraph Cloud["Gemini API"]
    Gemini["ai.interactions.create\n(model: gemini-helium, store: false)\nStrict JSON Schema"]
  end

  Mic -- "base64 audio (in-memory) or text\n+ local date, time, timeZone" --> API
  API -- "GEMINI_API_KEY (server-only)" --> Gemini
  Gemini -- "Transcript + structured tasks JSON" --> API
  API -- "Validated JSON" --> Review
  Review --> Conflict
  Conflict --> Store
  Store --> Remind
```

## Setup

### Prerequisites
- Node.js 20+
- A Gemini API key

### Local Development
1. Install dependencies:
   ```bash
   npm install
   ```
2. Create a local environment file from `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` in `.env` (never prefix it with `VITE_` or commit `.env` to git).
3. Start the full-stack dev server (Express + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

### Running Tests & Checks
```bash
# Run unit tests for conflict detection, date handling, and .ics generation
npm test

# Type-check TypeScript
npm run lint

# Build production frontend bundle
npm run build
```

## Limitations

- **Reminders require an open tab**: Browser notifications are triggered via client-side polling while the SayPlan tab stays open. Closing the browser stops local reminders (export to `.ics` for OS-level calendar alerts).
- **Audio recording requires HTTPS / localhost**: Browsers restrict `getUserMedia` to secure contexts. When unavailable or denied, use the built-in **Type** tab.
- **No cross-device sync**: Tasks live strictly in the current browser's `localStorage` to keep setup zero-config and private. Clearing site data removes saved tasks.
- **Single-clip limit**: Voice notes are capped at 2 minutes / 8 MB decoded audio per request.

## Future Work

- **Service Worker Push Reminders**: Add background Web Push notifications so reminders fire even when the tab is closed.
- **Two-Way Calendar Sync**: Optional Google Calendar OAuth integration for syncing events directly instead of manual `.ics` export.
- **Recurring Tasks**: Support spoken patterns like *"every Monday at 9 AM"* or *"har roz subah 7 baje yoga"*.
- **Cloud Sync & Accounts**: Optional encrypted sync across mobile and desktop devices.
- **Auto-Slot Suggestions**: Suggest open time windows automatically when `conflictDetection.ts` flags an overlap.
