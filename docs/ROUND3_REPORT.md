# BriefReady — Round 3 Final Product Report

- **Live Web App:** [https://code-cracker.vercel.app/](https://code-cracker.vercel.app/) (Frontend on Vercel)
- **Live API Backend:** [https://tryhackingme.onrender.com/](https://tryhackingme.onrender.com/) (Node/Express on Render)
- **Repository:** [https://github.com/patelmanan112/tryHackingMe](https://github.com/patelmanan112/tryHackingMe) · **License:** [Apache-2.0](../LICENSE)
- **Printable PDF:** [BriefReady_Round3_Final_Submission.pdf](BriefReady_Round3_Final_Submission.pdf)

---

## 1. Problem & Target Users

Freelancers, boutique agencies, and independent technical consultants regularly receive unstructured project requests by WhatsApp, email, or short calls — for example: *"Build a website with a gallery ASAP."* Key parameters (page count, copy/photo ownership, payment scope, budget ceiling, and concrete launch dates) are routinely omitted or vague. Standard AI summaries often silently fill those gaps with plausible-sounding assumptions, turning missing facts into accidental scope commitments before quoting.

**Target setting:** Freelancers and small 1–10 person teams who need a lightweight pre-quote intake studio that captures *only* client-backed evidence while flagging ambiguity before any contract or checklist is locked.

## 2. Solution & End-to-End Workflow

BriefReady isolates client wording as untrusted data and turns pasted messages or discovery call recordings into an evidence-verified draft brief:

1. **Intake (Text or Audio):** Paste a client message (or select/record call audio). Show privacy warnings and active engine routing (`Local → Cloud`, `Cloud → Local`, or `Local only`).
2. **Schema + Quote Verification:** `POST /api/analyze` validates JSON with Zod (`shared/schema.ts`, retrying once on malformed LLM output) and verifies every `CONFIRMED` quote character-for-character against the raw input (`server/validation/quoteChecker.ts`), checking clause-level negation (`server/validation/negation.ts`) and cross-turn risks (`server/services/contradictionDetector.ts`).
3. **Traceable Evidence & Checklist:** Confirmed items enter the base checklist; vague/ambiguous items become `UNCLEAR`; unstated decisions stay `MISSING` (`"To be confirmed"`). Every finding links back to highlighted verbatim quotes (`/project/:id/evidence`).
4. **Human-Gated Client Clarification Loop:** Share a `#fragment` link (`/client-answer/:id#s=...`) so the client answers blocker questions without an account. Returning replies queue as **Pending Review** cards (`Confirm` with optional wording edit, `Exclude`, or `Keep open`) and never auto-confirm scope or reach re-analysis while pending.
5. **Scope Lock & Change Request Check:** Once confirmed scope is locked (`lockedScope`), new incoming messages are checked in isolation against locked findings and exclusions (`IN_SCOPE`, `CONFLICT`, `NEW_REQUEST`, `NEEDS_REVIEW`), paired with fixed neutral `[price]`/`[time]` draft replies and an exportable Change Request Log.
6. **Export:** Export draft brief Markdown (`.md`), Word (`.docx`), PDF (`.pdf`), or client notes (excluding pending unreviewed replies until decided).

## 3. Architecture & Key Technical Decisions

- **Frontend (`client/`):** React 19, React Router 7, Vite 6, Tailwind CSS 4, Framer Motion, Lucide Icons, route-level lazy loading + dynamic `docx` / `jsPDF` chunk imports.
- **Backend (`server/`):** Express 4, Multer memory uploads (32 KB JSON limit, 10k char cap, 10 MB audio cap), configurable `TRUST_PROXY` per-IP rate limiting, zero request-body logging, security headers (`nosniff`, `DENY`, `no-referrer`), and `GET /api/health`.
- **Audio & LLM Routing:** Offline rule-based `MockLlmAdapter` + `ffmpeg-static` 16 kHz mono PCM decoding + `Xenova/whisper-tiny.en` when RAM allows (`DISABLE_LOCAL_WHISPER=false`), alongside `GeminiLlmAdapter` (with automatic `503`/`429` retry + active backup model failover across `gemini-3.5-flash-lite`, `gemini-flash-lite-latest`, `gemini-flash-latest`, `gemini-3-flash-preview`), `OpenAI`, and `Anthropic` adapters. Note: on Render's 512 MB free tier (`DISABLE_LOCAL_WHISPER=true`), uploaded audio routes directly via cloud transcription or demo clip fallback transcript.
- **No Server Database:** Signed-in/Demo user workspaces isolate inside browser `localStorage` (`usr_*`), guest briefs remain in memory only, and clarification links carry tokens inside `#fragment` hashes so scope text never enters web server HTTP logs or `Referer` headers.

## 4. Impact

- **Eliminates silent scope hallucination:** Across both the **51-case local/stress benchmark suite** and the **8-case live Google Gemini API evaluation**, BriefReady achieved **0% unsupported confirmation leakage** and **100% confirmed-only checklist integrity**.
- **Stops premature confirmation of ambiguous client replies:** Replaced auto-classifying client replies with explicit human review cards (`Confirm`, `Exclude`, `Keep open`) and isolated pending answers from analyzer re-runs.
- **Prevents unquoted post-lock scope creep:** `Scope Lock` freezes confirmed scope snapshots independently of later edits, catches conflicting removals (`CONFLICT`), and drafts neutral `[price]`/`[time]` client responses without inventing numbers.

## 5. Three Round 2 → Round 3 Improvements Delivered

1. **Audio Call Intake & Whisper Pipeline:** `ffmpeg-static` 16 kHz mono normalization + `Xenova/whisper-tiny.en` local STT, built-in 24/7 Motorcycle Shop demo WAV, optional live mic caption fallback (disabled in `Local only`), and `DISABLE_LOCAL_WHISPER` cloud routing for 512 MB hosts ([localWhisper.ts](../server/services/localWhisper.ts), [AudioIntakePanel.tsx](../client/src/components/AudioIntakePanel.tsx)).
2. **Multi-Engine Routing, Failover & Health Readiness:** `Local → Cloud`, `Cloud → Local`, and `Local only` strategies across Gemini, OpenAI, Anthropic, and local analyzer, Gemini `503`/`429` retry + model failover, `GET /api/health`, and a 25–50s Render wake notice ([analyzeService.ts](../server/services/analyzeService.ts), [geminiAdapter.ts](../server/adapters/geminiAdapter.ts), [app.ts](../server/app.ts)).
3. **Human-Gated Clarification Loop, Contradiction Detection & Scope Lock Check:** Cross-turn risk flags ([contradictionDetector.ts](../server/services/contradictionDetector.ts)), `#fragment` client links + Pending Review cards ([clarificationLink.ts](../client/src/utils/clarificationLink.ts), [ScopeDiffPanel.tsx](../client/src/components/ScopeDiffPanel.tsx)), `.docx`/`.pdf` exports, and post-lock change-request classification ([changeRequestCheck.ts](../client/src/utils/changeRequestCheck.ts)).

## 6. Testing, Benchmark & Structured Evaluation Evidence

- **Automated Test Suite (`npm test`):** **81 passing tests across 10 Vitest files** covering Zod schemas, quote & negation boundaries, INR/multi-currency budgets, content responsibility & quantity constraints, contradiction rules, API rate-limiting/errors/failover, audio PCM decoding, clarification review queueing, follow-up thread isolation, Scope Lock / Change Request Check, UI SSR/accessibility rendering, and `.docx`/`.pdf` export generation, plus `tsc --noEmit`, Rollup `manualChunks` (`83.07 kB` entry JS), and production builds.
- **Automated Regression Benchmark ([BENCHMARK_SCORECARD.md](BENCHMARK_SCORECARD.md)):**
  - `Local Analyzer + Whisper (Offline)`: **51/51 cases passed**, 100% verbatim quote precision, **0% unsupported confirmations**, 100% contradiction recall, 2.32 ms avg latency.
  - `Hallucination-Stress Verification Harness`: **51/51 cases passed**, **0% unsupported confirmations** (verifying injected false claims are stripped).
  - `Google Gemini API` (`--live-gemini` 8-case subset): **8/8 passed**, **0% unsupported confirmations**, 100% schema pass, 23,077.23 ms avg latency. *(OpenAI and Anthropic are supported at runtime and not included in the scorecard table.)*
- **Structured Review & Live E2E Walkthroughs:** During Round 3 evaluation, we tested real ambiguous client replies (`"We don't want online payments"`, `"I need to ask my partner first"`, `"Yes"`, `"No, only digital downloads"`), an unseen rambling WhatsApp message, and two full live browser E2E walkthroughs across desktop (`1280×800`) and mobile (`390×844`) on Vercel + Render (`0` console errors, `0` failed HTTP requests, resolving 6 real defects including mobile overflow, pending-answer re-analysis leakage, and dual `IN_SCOPE`+`CONFLICT` negation cards). *(Note: additional external freelancer user sessions were not formally logged outside team/judge review testing.)*

## 7. Accessibility, Security & Responsible Design

- **Accessibility:** **203 `aria-*` and `role=` attributes** across `client/src/`, semantic landmarks (`header`, `nav`, `main`, `section`), keyboard `Ctrl+Enter` analysis shortcut, explicit `<label htmlFor=...>` bindings, accessible button names (`aria-label="Register"`), `aria-live="polite"` status announcements, inline `alertdialog` / `dialog` confirmations, non-color text status tags (`CONFIRMED`, `UNCLEAR`, `MISSING`, `IN_SCOPE`, `CONFLICT`), visible `:focus` rings, and high-contrast `#1F1B16` ink on `#FDFBF7` / `#F7F4EE` surfaces.
- **Responsible AI & Human Oversight:** Every output carries explicit `Draft · manual review required` banners, user edits carry `origin: "user"`, no client reply auto-confirms deliverables, and no change request enters scope without an explicit click.

## 8. Known Limitations & Roadmap

- **Limitations:** Browser-local storage only (`localStorage` per profile for signed-in/Demo, in-memory for guests); cross-device client replies require copying `#r=` links; Render free-tier wakes in 25–50s with `DISABLE_LOCAL_WHISPER=true`; local Whisper is English-only; `#fragment` URL tokens are unencrypted.
- **Now (Shipped R3):** Whisper/cloud audio intake, multi-provider failover + `/api/health`, human-gated review queue, `#fragment` links, Scope Lock + Change Request Check, `.docx`/`.pdf` exports.
- **Next:** Encrypted expiring server reply relay, live benchmark matrix including OpenAI & Anthropic, Playwright browser CI.
- **Later:** Multilingual Whisper, custom industry rule packs, signed stakeholder approvals, Notion/Linear/Slack export.

## 9. Team Contributions & Mandatory Disclosures

- **Team Contributions & Benchmark:** Detailed per-file disclosures are in [AI_DISCLOSURE.md](AI_DISCLOSURE.md) and test logs in [TESTING_AND_CHANGES.md](TESTING_AND_CHANGES.md).

| Member | Contribution |
| --- | --- |
| [Manan Patel](https://github.com/patelmanan112) | LLM adapters (Gemini retry/failover, OpenAI, Anthropic), extraction prompts, local Whisper audio pipeline |
| [Aryan Sabasana](https://github.com/Aryansabasana) | React UI, responsive desktop/mobile layout, accessibility attributes, brief editor, Scope Diff & Change Request UI, exports |
| [Kamlesh Chandela](https://github.com/kamleshchandela) | Express backend (`/api/analyze`, `/api/health`), Zod schemas, quote/negation checking, contradiction detector, 81 automated tests & 51-case benchmark |

- **Open-Source Software & Models:** React 19, React Router 7, Tailwind CSS 4, Framer Motion, Lucide Icons, Express 4, Multer, Zod 4, Wavefile, docx, jsPDF, Vite 6, Vitest 5, Supertest, TypeScript 5, `ffmpeg-static`, `@huggingface/transformers` (`Xenova/whisper-tiny.en`), MIT/Apache-compatible open-source packages under BriefReady's Apache-2.0 license.
- **External APIs & Hosting:** Google Gemini API (`gemini-3.5-flash-lite` + failover models), optional OpenAI / Anthropic APIs, Vercel (frontend hosting), Render (backend hosting).
- **AI Assistance Disclosure (Rules 6 & 7 / Submission Integrity):** All repository code was written during the event window starting `2026-12-10` without pre-built external templates. AI coding assistants were used alongside our team for code drafting, refactoring, test generation, documentation drafting, and automated browser QA; all code behavior, tests, and live deployments were verified directly by the team.
