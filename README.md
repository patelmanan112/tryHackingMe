<div align="center">

# BriefReady

**Evidence-backed scope clarification studio for freelancers and small teams.**

Turn messy client messages or discovery call recordings into verified findings, source-highlighted verbatim quotes, a confirmed-only deliverables checklist, and blocker-ranked clarifying questions—before you quote.

[![Tests](https://img.shields.io/badge/tests-38%20passed-166534?style=flat-square)](#testing--verification)
[![Benchmark](https://img.shields.io/badge/benchmark-32%2F32%20passed-1D4ED8?style=flat-square)](#3-automated-32-case-benchmark--regression-scorecard)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-1D4ED8?style=flat-square)](#tech-stack)
[![Storage](https://img.shields.io/badge/storage-ephemeral%20session-5E554A?style=flat-square)](#privacy--security-guardrails)
[![Providers](https://img.shields.io/badge/LLM-Gemini%20%7C%20OpenAI%20%7C%20Anthropic%20%7C%20Local%20Whisper-1F1B16?style=flat-square)](#tech-stack)

<br />

<img src="docs/briefready-home.png" alt="BriefReady Intake Studio — Warm Drafting Paper UI" width="100%" />

</div>

---

## Why BriefReady

Most scope disputes start before a project begins: a client writes *"Build a website with a gallery ASAP"*, assumptions silently turn into unpaid deliverables, and estimates go out before critical unknowns are settled.

**BriefReady** isolates raw client wording as untrusted data, verifies every extracted claim against the exact source text on the server, and refuses to promote unverified or ambiguous items into your deliverables checklist.

---

## Key Capabilities

### 1. Strict Evidence Classification & Verbatim Quote Checking
- **`CONFIRMED`** — Explicit requirements backed by at least one exact verbatim substring in the input or call transcript.
- **`UNCLEAR`** — Vague, subjective, or conflicting wording (*"ASAP"*, *"modern"*, *"WordPress or React"*) quoted inline for clarification.
- **`MISSING`** — Unsettled requirements with no invented quotes, explicitly labeled **`To be confirmed`**.
- **Automatic Downgrade (`quoteChecker.ts`)** — Every `CONFIRMED` quote returned by an LLM is checked verbatim against the submitted source text. If any quote fails exact verification, the finding is automatically downgraded to `UNCLEAR`, flagged `NEEDS REVIEW`, and stripped from all deliverables checklist references.

### 2. Confirmed-Only Checklist & Blocker-Ranked Questions
- **Confirmed-Only Deliverables**: Checklist items can only reference verified `CONFIRMED` finding IDs (enforced by Zod `superRefine` rules in `shared/schema.ts`).
- **Blocker Priority**: Clarifying questions are ranked strictly in descending severity (`critical` -> `high` -> `medium` -> `low`), focused on the top blockers first, with `Asked` tracking and stage-gated **Upcoming / Next-Call Questions**.
- **Manual Verifications, Milestones & Exclusions**: Plan internal verification tasks, phase milestones, and out-of-scope exclusions inside `BriefEditor` without contaminating client-confirmed items.

### 3. Live Voice Recording, Audio Upload & Offline Whisper STT
- **Browser Mic & File Upload (`AudioIntakePanel.tsx`)**: Record live microphone audio via `MediaRecorder` or upload `.mp3`, `.wav`, `.webm`, `.m4a`, or `.ogg` clips (up to **10 MB** in memory), plus a built-in **24/7 Motorcycle Shop Demo Call** (`client/public/demo/motorcycle-shop-call.wav`).
- **Multimodal Gemini + Local Offline Whisper Fallback (`localWhisper.ts`)**:
  - Uses Gemini multimodal `inlineData` (or OpenAI Whisper) when external providers are active.
  - Runs **`Xenova/whisper-tiny.en`** (`@huggingface/transformers` + bundled `ffmpeg-static` + `wavefile`) locally on your CPU in offline `mock` mode or whenever an upstream provider returns `HTTP 503` / outage errors.
- **Real-Time Progress Ticker (`AnalysisScanner.tsx`)**: Displays live percentage progress and second-by-second status updates while transcribing and extracting findings.

### 4. Multi-Project Session Threads, Selectable Engines & 503 Resilience
- **Session History & Follow-Up Replies**: Manage multiple active briefs in memory across `/`, `/project/:projectId`, and `/history`, append client follow-up replies to re-evaluate combined threads, and export clean **Markdown** (`.md` download or clipboard copy).
- **Three Selectable Engines on Intake (`analyzeService.ts`)**:
  - **`Local → Gemini`** *(Default)*: Runs the local heuristic analyzer + local Whisper STT first; automatically escalates to Google Gemini if the local model cannot extract concrete scope or fails.
  - **`Gemini → Local`**: Runs Google Gemini first and transparently falls back to the local analyzer (`Response by local server (not Gemini)`) on transient `HTTP 503` / `429` errors.
  - **`Local only`**: Runs 100% offline with zero external API calls.
- **Cold-Start Warm-Up**: Automatically wakes sleeping cloud backends (such as Render free tier) on page load and shows live status notices when startup takes more than a few seconds.

### 5. Human Oversight & Clear Ownership Boundaries
- Every generated brief is explicitly labeled **`Draft · manual review required`**—the client remains the sole authority on unresolved scope.
- User-added or edited titles, summaries, findings, checklist items, questions, milestones, and exclusions are clearly tagged (`User-edited · not client-confirmed`) so team edits never impersonate client confirmation.

### 6. Round 3 Deliverables & Client Handoff Exports
- **Client Clarification Link & `v1 → v2` Scope Diff Tracker (`/clarify`, `ScopeDiffPanel.tsx`)**: Share a zero-account read-only clarification URL containing confirmed scope and ranked blocker questions; import the client's `BRIEFREADY_REPLY_V1` response or return URL back into the studio to promote resolved items into confirmed scope and compute an explicit **`v1 → v2` Scope Diff** with clarity progression.
- **Cross-Message Contradiction & Hidden Risk Detector (`contradictionDetector.ts`, `ContradictionsPanel.tsx`)**: Detects conflicting constraints within requests or across follow-up threads (e.g., rush deadlines vs. complex ERP/HIPAA scope, micro-budgets vs. custom platforms, static framing vs. stateful checkout, or cross-message deadline reversals) with quote-verified evidence and click-to-highlight support.
- **Confirmed Scope `.docx`, `.pdf` & Shareable Client Notes (`exportBriefDocs.ts`)**: Export confirmed client deliverables, verbatim evidence quotes, checklist items, and auto-generated **Shareable Client Notes** (assumptions, risk mitigations, and remaining blocker questions) as formatted **Word (`.docx`)**, **PDF (`.pdf`)**, Markdown (`.md`), or clipboard text.
- **Automated 32-Case Benchmark & Regression Scorecard (`/benchmark`, `npm run benchmark`)**: Evaluates 32 vague, contradictory, spoken-call, and adversarial prompt-injection cases, proving **100% verbatim quote precision** and **0% unsupported confirmation leakage** across both the Local Analyzer and a synthetic Hallucination-Stress Provider.

---

## Privacy & Security Guardrails

- **No Database or Persistence**: Zero database, user accounts, email integrations, or automatic client messaging. All project history lives strictly in browser memory and clears on reload; uploaded audio is parsed via `multer.memoryStorage()` and never stored.
- **No Request Text Logging**: Client messages, transcripts, and audio bytes are never written to console or error logs.
- **Prompt Injection Defense**: Client requests are wrapped inside `<client_request_data>` tags and treated strictly as data—never instructions.
- **Server-Side Keys & Hard Limits**: API keys stay strictly on the server; `POST /api/analyze` enforces JSON size limits (`32kb`), character bounds (`MAX_REQUEST_CHARS=10000`), audio upload caps (`10 MB`), sliding-window IP rate limiting (`RATE_LIMIT_MAX=20` per `60s`), and HTTP security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`).

---

## Architecture & Project Structure

```text
cracker/
├── client/                         # React 19 + Vite + Tailwind CSS v4 frontend
│   ├── public/demo/
│   │   └── motorcycle-shop-call.wav # Built-in demo call audio clip
│   └── src/
│       ├── components/             # AppHeader, AudioIntakePanel, AnalysisScanner,
│       │                           # BriefEditor, ContradictionsPanel, FindingsSection,
│       │                           # HighlightableRequest, ProjectThreadPanel, ScopeClarityMeter, ScopeDiffPanel
│       ├── context/                # BriefSessionContext (session state, threads & clarification import)
│       ├── data/                   # benchmarkScorecard.json
│       ├── pages/                  # IntakePage (/), ProjectBriefPage (/project/:id),
│       │                           # ClarifyPage (/clarify), HistoryPage (/history), BenchmarkPage (/benchmark)
│       └── utils/                  # highlightQuotes, formatCopy, exportBriefDocs, clarificationLink, projectHistory
├── server/                         # Node.js + Express backend
│   ├── adapters/                   # mockAdapter, geminiAdapter, openaiAdapter, anthropicAdapter
│   ├── middleware/                 # rateLimiter
│   ├── prompts/                    # extractionPrompt (text & audio transcription prompts)
│   ├── services/                   # analyzeService, contradictionDetector, localWhisper, benchmarkRunner
│   ├── validation/                 # quoteChecker (verbatim verification + downgrade + contradiction merge)
│   ├── app.ts                      # Express app & POST /api/analyze endpoint
│   ├── boot.mjs                    # Low-memory production launcher (dist-server or tsx fallback)
│   └── index.ts                    # Server entrypoint
├── shared/                         # Shared runtime contracts & provider metadata
│   ├── schema.ts                   # Zod schemas & cross-field invariants
│   └── providerInfo.ts             # Public non-secret provider metadata
├── docs/
│   ├── briefready-home.png         # Front UI screenshot
│   ├── BENCHMARK_SCORECARD.md      # Generated 32-case regression scorecard report
│   └── BriefReady_Round3_Final.pdf # Final Round 3 product submission PDF
├── tests/                          # Vitest unit & Supertest integration suites
├── .env.example                    # Safe environment configuration template
└── package.json
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, React Router v7, Vite 6, Tailwind CSS v4, Framer Motion, Lucide React |
| **Backend** | Node.js, Express 4, Multer (in-memory uploads), Zod |
| **Cloud LLMs** | Google Gemini (`gemini-3.5-flash-lite` default), OpenAI (`gpt-4o-mini`), Anthropic (`claude-3-5-haiku-latest`) |
| **Local Offline Models** | `@huggingface/transformers` (`Xenova/whisper-tiny.en`), `ffmpeg-static`, `wavefile`, heuristic `MockLlmAdapter` |
| **Testing** | Vitest 3, Supertest 7, TypeScript `5.7` (`tsc --noEmit`) |

---

## API Endpoint

BriefReady exposes a single analysis endpoint: **`POST /api/analyze`**

- **Text mode (`application/json`)**: `{ "text": "Build a website with a gallery ASAP." }`
- **Audio mode (`multipart/form-data`)**: `audio` file field + optional `fallbackTranscript` field
- **Response (`200 OK`)**: Zod-validated `AnalyzedBrief` containing `projectTitle`, `summary`, `findings`, `checklist`, `questions`, `upcomingQuestions`, `manualVerifications`, `sourceType`, optional `transcript`, `isDraft: true`, `requiresManualReview: true`, `warnings`, and `provider`.
- **Error Responses**: `400` (`INVALID_INPUT`, `INVALID_JSON`, `INVALID_AUDIO_UPLOAD`), `413` (`PAYLOAD_TOO_LARGE`, `AUDIO_TOO_LARGE`), `422` (no speech detected), `429` (`RATE_LIMITED` with `Retry-After`), `501` (provider lacks audio support), `502` (`MALFORMED_MODEL_OUTPUT` / upstream error when fallback is disabled), `503` (`PROVIDER_NOT_CONFIGURED`).

---

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment (Optional)

BriefReady works out of the box with `LLM_PROVIDER=mock` (local Whisper STT + deterministic domain extractor) without any API keys. To use Gemini, OpenAI, or Anthropic, copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Key environment variables in `.env.example`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Backend Express server port |
| `NODE_ENV` | `development` | Set `production` to serve built `client/dist` |
| `LLM_PROVIDER` | `mock` | `mock` \| `gemini` \| `openai` \| `anthropic` |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Google Gemini credentials & model |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI credentials & model |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | `claude-3-5-haiku-latest` | Anthropic credentials & model |
| `LOCAL_WHISPER_MODEL` | `Xenova/whisper-tiny.en` | Local ONNX Whisper speech-to-text model |
| `DISABLE_LOCAL_WHISPER` | `false` | Set `true` on tight 512 MB hosts to route audio straight to Gemini |
| `MAX_REQUEST_CHARS` | `10000` | Maximum input/transcript character count |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | `60000` / `20` | Sliding-window rate limit per IP |
| `CORS_ORIGIN` | `*` | Allowed frontend origins for split Vercel + Render/Railway deployment |
| `VITE_API_BASE_URL` | *(empty)* | Deployed backend URL for split Vercel builds |
| `VITE_LLM_PROVIDER` | `mock` | Initial UI provider label hint |

### 3. Run in Development

Starts Express (`http://localhost:3001`) and Vite (`http://localhost:5173`) concurrently:

```bash
npm run dev
```

### 4. Build & Run in Production

```bash
npm run build
NODE_ENV=production npm start
```

On Windows PowerShell:

```powershell
npm run build
$env:NODE_ENV="production"; npm start
```

---

## Testing & Verification

Run all unit, benchmark, and API integration tests (`vitest run`):

```bash
npm test
```

Run the standalone **32-case regression scorecard generator** (outputs [docs/BENCHMARK_SCORECARD.md](docs/BENCHMARK_SCORECARD.md) and updates the `/benchmark` UI data):

```bash
npm run benchmark
```

Test coverage across **8 test suites (38 tests)**:
- `tests/schema.test.ts` — Zod contracts, confirmed-only checklist enforcement, and blocker rank ordering
- `tests/quoteChecker.test.ts` — Verbatim quote checking, downgrade to `UNCLEAR`, checklist pruning, and contradiction verification
- `tests/projectHistory.test.ts` — Session history tracking and multi-message thread updates
- `tests/uiUtils.test.ts` — Quote highlight segmenting and Markdown/question clipboard formatters
- `tests/round3Features.test.ts` — Client Clarification Link round-trip encoding, `v1 → v2` scope diff transitions, shareable client notes, `.docx` Word blob, and `.pdf` export verification
- `tests/benchmark.test.ts` — Automated 32-case regression scorecard (100% pass rate, 0% unsupported confirmation leakage, 100% prompt-injection safety)
- `tests/localWhisper.test.ts` — Stereo WAV to 16 kHz mono `Float32Array` PCM decoding via `ffmpeg-static`
- `tests/api.test.ts` — `POST /api/analyze` end-to-end checks (required test case, retry on malformed LLM output, prompt injection resistance, rate limits, audio uploads, `DISABLE_LOCAL_WHISPER=true` Gemini audio escalation, HTTP 503 local fallback, natural-language timelines, and zero request logging)

Run TypeScript typechecking:

```bash
npm run typecheck
```

---

## Contributors

| GitHub | Role |
| --- | --- |
| [@Aryansabasana](https://github.com/Aryansabasana) | UI Development & Experience |
| [@kamleshchandela](https://github.com/kamleshchandela) | Backend Architecture, Verification & Testing |
| [@patelmanan112](https://github.com/patelmanan112) | LLM Adapters, Prompting & Local Whisper STT |
