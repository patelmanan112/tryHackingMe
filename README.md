<div align="center">

# BriefReady

### Know what the client actually asked for, before you quote.

An evidence-backed scope studio for freelancers and small teams.
Paste a client message or record a discovery call, and get a draft brief where every confirmed requirement is tied to the client's own words.

**[Live demo](https://code-cracker.vercel.app/)** · **[Round 3 report](docs/ROUND3_REPORT.md)** · **[Round 3 PDF](docs/BriefReady_Round3_Final_Submission.pdf)** · **[Benchmark scorecard](docs/BENCHMARK_SCORECARD.md)** · **[Sample Word (.docx)](docs/sample-confirmed-brief.docx)** · **[Sample PDF](docs/sample-confirmed-brief.pdf)**

> Interactive 60–90s judge walkthrough: click **Demo account** on the live site to load a sample project, inspect quotes, queue client replies for human review, test Scope Lock + Change Request Check, and export Word/PDF. *(Optional: add a hosted 60–90s demo video/GIF URL here before final submission.)*

Built by **Team Code Crackers** for the **TryHackingMe Hackathon**

<img src="docs/briefready-home.png" alt="BriefReady intake screen" width="100%" />

</div>

## Documentation
- [Project report](docs/REPORT.md) (plus [full Round 3 report](docs/ROUND3_REPORT.md) & [PDF](docs/BriefReady_Round3_Final_Submission.pdf))
- [Privacy, security, accessibility and responsible design](docs/RESPONSIBLE_DESIGN.md)
- [Testing evidence and changes](docs/TESTING_AND_CHANGES.md)
- [User feedback](docs/USER_FEEDBACK.md)
- [AI and tools disclosure](docs/AI_DISCLOSURE.md)
- [Benchmark scorecard](docs/BENCHMARK_SCORECARD.md)

---

## Contents

- [What we improved](#what-we-improved)
- [The problem](#the-problem)
- [Our solution](#our-solution)
- [Try it in 2 minutes](#try-it-in-2-minutes)
- [What makes it different](#what-makes-it-different)
- [Features](#features)
- [How it works](#how-it-works)
- [Testing and benchmark](#testing-and-benchmark)
- [User and judge evaluation summary](#user-and-judge-evaluation-summary)
- [Privacy and security](#privacy-and-security)
- [Accessibility and responsible design](#accessibility-and-responsible-design)
- [Tech stack](#tech-stack)
- [Run it locally](#run-it-locally)
- [Deploy](#deploy)
- [API](#api)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Disclosures (libraries, external AI & tools)](#disclosures-libraries-external-ai--tools)
- [Team](#team)

---

## What we improved

Between Round 2 and Round 3, we delivered three core engineering improvements while keeping human review in control of every confirmed scope decision:

1. **Audio Call Intake & Local Whisper Pipeline**
   - **Before:** Intake supported pasted text only; uploaded calls and browser mic recordings failed on varied codecs and low-memory hosts.
   - **After:** Uploaded MP3/WAV/WebM/M4A/OGG audio is decoded in-memory via `ffmpeg-static` to 16 kHz mono PCM for offline `Xenova/whisper-tiny.en` transcription, with live browser caption fallback (disabled in `Local only` mode), a built-in demo call WAV, and `DISABLE_LOCAL_WHISPER=true` cloud/fallback transcription routing on 512 MB hosts (such as our Render free-tier deployment).
   - **Evidence:** [`server/services/localWhisper.ts`](server/services/localWhisper.ts), [`client/src/components/AudioIntakePanel.tsx`](client/src/components/AudioIntakePanel.tsx), [`tests/localWhisper.test.ts`](tests/localWhisper.test.ts).

2. **Multi-Engine Routing & Resilient Provider Fallback**
   - **Before:** Requests depended on a single external Gemini call and broke during upstream `503` / quota spikes or cold starts.
   - **After:** Users choose between **Local → Cloud**, **Cloud → Local**, and **Local only** strategies across Google Gemini, OpenAI, Anthropic Claude, and the local deterministic analyzer with automatic fallback/escalation, transparent response origin labels, dedicated `/api/health` readiness checks, and a 25–50s Render cold-start notice.
   - **Evidence:** [`server/services/analyzeService.ts`](server/services/analyzeService.ts), [`server/adapters/providerFactory.ts`](server/adapters/providerFactory.ts), [`server/app.ts`](server/app.ts), [`tests/api.test.ts`](tests/api.test.ts).

3. **Human-Gated Clarification Loop, Contradiction Detection & Locked-Scope Change Check**
   - **Before:** Round 2 briefs had no cross-message contradiction checks, no post-quote client follow-up workflow, and an initial heuristic reply importer that auto-confirmed items from regex guesses.
   - **After:** Detects timeline/budget/scope contradictions across turns, shares `#fragment` client clarification links without server storage, queues every reply into **Pending Review** cards (`Confirm`, `Exclude`, `Keep open` with editable wording and zero auto-confirmation), enforces **Scope Lock & Change Request Check** (`IN_SCOPE`, `CONFLICT`, `NEW_REQUEST`, `NEEDS_REVIEW`) with fixed `[price]`/`[time]` draft replies, and exports `.docx`/`.pdf`/`.md` briefs containing change-request logs.
   - **Evidence:** [`server/services/contradictionDetector.ts`](server/services/contradictionDetector.ts), [`client/src/utils/clarificationLink.ts`](client/src/utils/clarificationLink.ts), [`client/src/components/ScopeDiffPanel.tsx`](client/src/components/ScopeDiffPanel.tsx), [`client/src/utils/changeRequestCheck.ts`](client/src/utils/changeRequestCheck.ts), [`tests/round3Features.test.ts`](tests/round3Features.test.ts), [`tests/changeRequestCheck.test.ts`](tests/changeRequestCheck.test.ts).

---

## The problem

A client writes: *"Build a website with a gallery ASAP."*

What does "ASAP" mean? How many pages? Who supplies the photos? What is the budget? Freelancers often fill these gaps with assumptions, send a quote, and discover the mismatch halfway through the project. The result is unpaid work, missed deadlines and disputes.

A general AI chatbot can summarise the message, but it can also add requirements the client never mentioned, and they read just as confidently as the real ones.

## Our solution

BriefReady sorts every finding into one of three states:

| Status | Meaning | Example from the sentence above |
| --- | --- | --- |
| **CONFIRMED** | The client said it. An exact quote backs it. | "website", "gallery" |
| **UNCLEAR** | The client said it, but it cannot be estimated yet. | "ASAP" |
| **MISSING** | The client never said it. No quote is invented. | Budget, pages, content ownership |

Only **CONFIRMED** findings can enter the extracted deliverables checklist. Everything else becomes a question, ranked by how badly it blocks the project.

---

## Try it in 2 minutes

Open **[code-cracker.vercel.app](https://code-cracker.vercel.app/)**.

1. Click **Demo account**. No sign-up is needed, and a sample motorcycle shop project is preloaded.
2. On the home page, paste this and click **Analyze request**:
   ```text
   Build a clinic appointment booking system with Stripe checkout ASAP. Needs to look modern and be affordable.
   ```
3. Check the results:
   - Booking, Stripe checkout and clinic are **confirmed** with quotes.
   - "ASAP", "modern" and "affordable" are **unclear**.
   - Questions about the deadline, payments and healthcare compliance come first.
   - A risk flag notes the tight budget against custom booking features.
4. Click a finding to see its quote highlighted in the original message.
5. In the scope diff panel, use **Auto-Fill Sample** to queue simulated client answers, then click **Confirm**, **Exclude**, or **Keep open** on each review card before the brief moves from v1 to v2.
6. Export the confirmed scope as Word, PDF or Markdown.

> The results in step 3 come from the local analyzer. If a request is escalated to Gemini, wording and categories may differ.

---

## What makes it different

**1. The server checks the quotes. It does not trust the model.**
Every quote on a CONFIRMED finding must appear character for character in the client's text or transcript. If it does not, the finding is downgraded to UNCLEAR, flagged for review and removed from the checklist. See [`server/validation/quoteChecker.ts`](server/validation/quoteChecker.ts).

**2. The rules are enforced in code, not only in the prompt.**
Zod schemas in [`shared/schema.ts`](shared/schema.ts) reject output where a checklist item points at an unconfirmed finding, a MISSING finding carries a quote, or questions are out of priority order.

**3. It works with no API key.**
A rule-based analyzer and a local Whisper speech-to-text model run on the server, so a cloud outage does not stop the demo.

**4. It closes the loop with the client.**
Send a clarification link, the client answers the open questions without an account, and you see exactly what changed between v1 and v2.

**5. A person stays in charge.**
Every brief is labelled *Draft · manual review required*, and edits by the team are tagged so they never pass as client confirmation.

---

## Features

### Intake
- Paste a client message (up to 10,000 characters) or pick a sample.
- Record from the microphone or upload MP3, WAV, WebM, M4A or OGG audio (up to 10 MB).
- Built-in demo call clip about a 24/7 motorcycle repair shop.
- Three engine choices:

| Engine | Behaviour |
| --- | --- |
| **Local → Cloud** (default) | Runs the local analyzer first and escalates to the configured cloud provider (`gemini`, `openai`, or `anthropic`) when helpful |
| **Cloud → Local** | Runs the configured cloud provider first and falls back to the local analyzer if it is unavailable or fails |
| **Local only** | Makes no calls to an external AI provider |

### Analysis
- Confirmed, unclear and missing findings with quote highlighting
- Scope clarity meter and a separate evidence view
- Clarifying questions ranked `critical` → `high` → `medium` → `low`, plus next-call questions
- Contradiction and hidden-risk flags, such as a rush deadline against a complex system, or a changed deadline across messages

### Workspace
- Editable brief with checklist, manual verification tasks, milestones and exclusions
- Follow-up messages added to the same project thread
- Project history
- Demo account, register and log in (see [limitations](#known-limitations))

### Client handoff
- Clarification link where the client answers questions and leaves a rating
- Replies queue into a **Pending Review** checklist with suggestion hints (`Confirm`, `Exclude`, `Keep open`) so nothing is confirmed or excluded automatically without human review
- **Scope Lock & Change Request Check** screens incoming messages against locked deliverables and exclusions (`IN_SCOPE`, `CONFLICT`, `NEW_REQUEST`, `NEEDS_REVIEW`), provides fixed draft replies with `[price]`/`[time]` placeholders, and logs every accepted, declined, or parked request
- Export to `.docx`, `.pdf`, `.md` or clipboard, including shareable client notes and Change requests log

---

## How it works

```mermaid
flowchart TD
    A[Client message or call audio] --> B[Rate limit and size checks]
    B --> C{Audio?}
    C -- Yes --> D[Transcribe: Gemini, OpenAI or local Whisper]
    C -- No --> E[Analyzer: local rules or cloud LLM]
    D --> E
    E --> F[Validate JSON shape, one retry if malformed]
    F --> G[Verify every quote against the source]
    G --> H[Detect contradictions and risks]
    H --> I[Editable draft brief]
    I --> J[Client clarification link]
    J --> K[v1 to v2 scope diff]
```

---

## Testing and benchmark

```bash
npm test            # 81 tests in 10 files
npm run typecheck
npm run build
npm run benchmark                   # local + stress harness (51 cases)
npm run benchmark -- --live-gemini  # adds live 8-case Gemini subset when GEMINI_API_KEY is set
npm run smoke:live https://tryhackingme.onrender.com  # health + bakery analyze + 413 oversized smoke check
```

The 51-case regression suite covers vague requests (17 cases, including INR/rupee/lakh/euro/USD budgets, `"I will provide the photos"`, `"20 products"`, `"clean energy"`, `"pay by cash or card"`, and WhatsApp-style notes), contradictions (8 cases), call transcripts (8 cases), and adversarial/negation cases (18 cases).

| Suite measured | Cases passed | Unsupported confirmations | Checklist confirmed-only | Avg latency |
| --- | --- | --- | --- | --- |
| Local Analyzer + Whisper (Offline) | 51/51 | 0% | 100% | 2.32 ms |
| Hallucination-Stress Verification Harness | 51/51 | 0% | 100% | 0.56 ms |
| Google Gemini API (`--live-gemini` 8-case subset) | 8/8 | 0% | 100% | 23,077.23 ms |

The stress harness deliberately injects an invented requirement and checklist item into each response to prove the server quote verification layer strips ungrounded claims.

**What this does and does not show:** these measured rows reflect the 51 offline regression cases and the 8-case live Google Gemini API subset run with `npm run benchmark -- --live-gemini`. OpenAI and Anthropic adapters are supported via `LLM_PROVIDER` and unit-tested, and are omitted from the measured scorecard table until run with live API keys.

---

## User and judge evaluation summary

Before closing Round 3, we evaluated the live deployed product (`https://code-cracker.vercel.app/` + `https://tryhackingme.onrender.com`) through structured judge-style E2E sessions and failure-case audits (detailed in [`docs/ROUND3_REPORT.md`](docs/ROUND3_REPORT.md)):

- **End-to-end live walkthroughs (desktop `1280x800` + mobile `390x844`):** Verified zero horizontal overflow (`375.2px <= 390px` across all tabs), zero console errors, zero `4xx`/`5xx` API responses, working **Demo account** onboarding, Scope Lock + Change Request Check (`IN_SCOPE`, `CONFLICT`, `NEW_REQUEST`, `NEEDS_REVIEW`), and client reply handoff.
- **Tricky clarification failure audit (4 real regression cases):** Testing `"We don't want online payments"`, `"I need to ask my partner first"`, `"Yes"`, and `"No, only digital downloads"` exposed unsafe silent auto-confirmation by regex heuristics; fixed by moving every reply into human-gated **Pending Review** cards (`Confirm`, `Exclude`, `Keep open`) and blocking pending answers from re-entering analyzer prompts.
- **Hostility & edge-case checks:** Tested messy WhatsApp-style rambling messages, negation lists, cold-start `/api/health` recovery, and `.docx`/`.pdf`/`.md` exports containing empty and populated Change Request Logs.
- *Note on external interviews:* No unrecorded external freelancer interview quotes are invented or claimed here.

---

## Privacy and security

- **No server database.** The server does not store client text, audio, or clarification replies. Uploads are held in memory; local audio decoding uses temporary files that are deleted after use.
- **Browser storage.** Signed-in and demo users have projects saved in this browser's `localStorage` under per-user keys (`usr_*`). Guest briefs are not persisted across reloads.
- **Fragment-only clarification links (`#s=` and `#r=`).** Portable share and return links store tokens in the URL fragment after `#` so clarification payloads stay in the browser and never hit web server HTTP access logs or `Referer` headers (unencrypted locally, so anyone holding the link can decode it).
- **External providers.** With Gemini, OpenAI, or Anthropic enabled (including escalation from `Local → Cloud`), request text or audio is sent to that provider. Choose **Local only** to keep analysis offline and disable browser vendor mic captions.
- **No request logging.** Client wording and audio are never written to server logs.
- **Prompt injection & limits.** Client text is wrapped as data and verified against verbatim quotes. Server enforces 32 KB JSON body, 10,000 characters, 10 MB audio, 20 req/min rate limit (with configurable `TRUST_PROXY`), and `nosniff`, `X-Frame-Options: DENY`, `no-referrer`.

---

## Accessibility and responsible design

- **Semantics & keyboard navigation:** Across `client/src/`, UI components include 203 `aria-*` and `role` attributes, explicit `<label htmlFor>` pairings, semantic landmarks (`<main>`, `<header>`, `<nav>`), ARIA `tablist`/`tabpanel` semantics on `BriefEditor`, preserved `:focus-visible` `2px solid #1D4ED8` outlines, `Escape` closing on modal dialogs, `<MotionConfig reducedMotion="user">`, and `Ctrl+Enter` form submission from the brief intake textarea.
- **Readability & non-color status cues:** High-contrast paper/ink palette (`#1F1B16` ink on `#FDFBF7` paper, with `#92400E` on `#FFFBEB`/`#FEF3C7` for `UNCLEAR`) pairs every finding state (`CONFIRMED`, `UNCLEAR`, `MISSING`, `EXCLUDED`) and verdict (`IN_SCOPE`, `CONFLICT`, `NEW_REQUEST`, `NEEDS_REVIEW`) with explicit text badges and icons rather than color alone, with responsive desktop and mobile layouts (`390x844` verified with zero horizontal overflow). See [`docs/RESPONSIBLE_DESIGN.md`](docs/RESPONSIBLE_DESIGN.md).
- **Human-in-the-loop oversight:** BriefReady enforces **Human Oversight** across every stage: drafts render clearly as **Draft · manual review required**, client clarification replies queue in **Pending Review** without auto-confirming findings, manual edits remain visibly labeled (`origin: "user"`), and post-quote change requests generate advisory `[price]` / `[time]` templates rather than inventing estimates.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, React Router 7, Vite 6, Tailwind CSS 4, Framer Motion, Lucide |
| Backend | Node.js, Express 4, Multer, Zod |
| AI | Google Gemini (`gemini-3.5-flash-lite` default), OpenAI, Anthropic |
| Local AI | `Xenova/whisper-tiny.en`, `ffmpeg-static`, rule-based analyzer |
| Export | `docx`, `jsPDF` |
| Testing | Vitest, Supertest, TypeScript |

---

## Run it locally

```bash
git clone https://github.com/patelmanan112/tryHackingMe.git
cd tryHackingMe
npm install
cp .env.example .env    # optional
npm run dev
```

Frontend: `http://localhost:5173` · API: `http://localhost:3001`

No API key is needed with the default `LLM_PROVIDER=mock`. The first local audio transcription downloads the Whisper model (about 40 MB).

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | `mock` | `mock`, `gemini`, `openai` or `anthropic` |
| `GEMINI_API_KEY` | empty | Needed when `LLM_PROVIDER=gemini` or for Gemini escalation |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | empty | Needed when `LLM_PROVIDER=openai` or `anthropic` |
| `DISABLE_LOCAL_WHISPER` | `false` | Set `true` on low-memory hosts |
| `TRUST_PROXY` | `0` | Number of trusted proxy hops for rate limiting (e.g. `1` behind Render/Nginx) |
| `CORS_ORIGIN` | `*` | Allowed frontend origin |
| `VITE_API_BASE_URL` | empty | Backend URL when frontend and API are deployed separately |

Production:

```bash
npm run build
NODE_ENV=production npm start
```

---

## Deploy

The live site uses Vercel (`https://code-cracker.vercel.app/`) for the static front end and Render (`https://tryhackingme.onrender.com`) for the API.
`vercel.json` builds `client/dist` (`npm run build:client`) with SPA rewrites, while `VITE_API_BASE_URL` is set in the Vercel project environment variables and points to the Render URL.
The Render host runs `npm start` (`node --max-old-space-size=320 server/boot.mjs`) with `TRUST_PROXY=1` and `DISABLE_LOCAL_WHISPER=true` because of its 512 MB memory limit, so audio on the live site uses a cloud transcription route (or fallback transcript). The offline Whisper path runs when you self-host (`>=1 GB RAM`) or run locally.
The free Render tier sleeps when idle. The first request can take 25 to 50 seconds, and the app shows a wake-up banner while it polls `/api/health`.

Run the smoke check against the deployed or local API:

```bash
npm run smoke:live https://tryhackingme.onrender.com
```

---

## API

- `GET /api/health` — returns `{ ok: true, service: "BriefReady API", provider, uptimeSec }` for readiness and cold-start checks.
- `POST /api/analyze` — accepts JSON text or `multipart/form-data` audio (`audio` file field).

```bash
curl -X POST http://localhost:3001/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"text":"Build a website with a gallery ASAP.","strategy":"local-only"}'
```

The response is a validated brief with findings, checklist, questions, contradictions, warnings and provider details.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input or upload |
| 413 | Text body or audio too large |
| 422 | No speech detected |
| 429 | Rate limited |
| 501 / 502 / 503 | Provider unsupported, failed or not configured |

---

## Project structure

```text
client/    React app: pages, components, session context, export utilities
server/    Express API, LLM adapters, analysis services, quote verification
shared/    Zod schemas used by both client and server
tests/     Unit, API and benchmark tests
docs/      Round 3 report & PDF, benchmark scorecard, UI screenshot, sample .docx/.pdf exports
```

Main pages: `/` intake · `/project/:id` brief · `/project/:id/evidence` evidence · `/history` · `/client-answer` client view · `/benchmark` · `/login`

---

## Known limitations

- **Accounts are browser-local (`localStorage`).** Demo and registered accounts isolate projects per browser profile (`usr_*`), while guest projects stay only in tab memory and clear on reload. Nothing syncs across separate devices without exporting or copying links.
- **Cross-device client replies require copying the return link or token.** Within the same browser, submitted answers queue automatically into **Pending Review**; across separate devices, the client copies the `#r=` return link or backup token back to their project lead.
- **A matching quote proves the words exist, not that they were interpreted correctly.** Review every draft brief, pending answer, and change-request card manually.
- **The local analyzer is rule-based** and handles common freelance/web/app scopes reliably, whereas cloud providers handle broader phrasing.
- **Local speech-to-text is English only** (`Xenova/whisper-tiny.en`) and requires >=1 GB RAM (`DISABLE_LOCAL_WHISPER=false`). On our 512 MB Render live backend (`DISABLE_LOCAL_WHISPER=true`), uploaded audio automatically routes through Google Gemini cloud transcription or the browser/demo fallback transcript instead.
- **Clarification links are encoded in `#fragment` URLs, not encrypted.** Using `#s=` / `#r=` prevents server logs from capturing payloads, but anyone holding the URL can decode it.

## Roadmap

### Shipped (Round 3)
- Audio intake with local Whisper and a cloud route for small hosts (`DISABLE_LOCAL_WHISPER=true`)
- Engine routing (`Local → Cloud`, `Cloud → Local`, `Local only`) with source labels, Gemini `503` failover, and `/api/health` wake-up banner
- Human-gated clarification loop, contradiction and risk detection, Scope Lock and change-request check
- Word, PDF and Markdown export, lazy routes, and Rollup `manualChunks` (`83.07 kB` entry JS)
- 51-case regression benchmark (+ 8-case live Gemini subset), 81 automated tests, live smoke script, and CI

### Next (first month after the hackathon, priority P1)
| Item | Why it matters | Done when |
| --- | --- | --- |
| Wider analyzer coverage: more currencies, units, responsibility phrases | Real messages use many formats | 100+ cases pass, including messages from real users |
| Live cloud benchmark (Gemini, OpenAI, Anthropic) beside the local results | Today only the local suite (51) and an 8-case Gemini subset are measured | Scheduled run publishes a side-by-side table across all three cloud providers |
| Encrypted short-expiry reply relay | Removes the copy-the-link step for remote clients | Client answers reach the owner on another device with token auth |
| Browser end-to-end tests (Playwright) | Audio, review and change-request flows are tested mostly via unit/SSR/live manual runs | Core flows run automatically in CI |
| Accessibility audit with a screen reader and an automated checker | Current claim is design intent, not audited | Findings fixed and results published in `docs/RESPONSIBLE_DESIGN.md` |

### Later (priority P2)
- Real accounts with server-backed projects and sync across devices
- More languages: multilingual Whisper models, translated questions
- Rule packs for other fields (marketing, events, construction)
- Signed stakeholder approval of confirmed scope
- Exports to Notion, Linear and Slack
- Team workspaces with roles and audit logs

### Risks and how we handle them
| Risk | Handling |
| --- | --- |
| Rule-based analyzer misses unusual phrasing | Ask a question instead of assuming; grow the test set; offer cloud engines |
| Cloud provider outages or quotas | Retry, secondary model failover, local fallback, and clear source labels |
| Client data sent to a cloud provider | "Local only" mode and plain privacy text |
| Over-trust in a draft brief | Manual-review label and human-gated confirmation |

### How we will know it works
Share of briefs where questions are sent, share of questions answered,
scope changes caught before work began, and user-reported rework before
and after use.

---

## Disclosures (libraries, external AI & tools)

In accordance with **Submission Integrity** and hackathon Rules 5–7:

- **Built during event window:** All BriefReady application code, adapters, validation pipelines, benchmark suites, and documentation were authored within the Dec 10–19, 2026 build window ([`ROUND3_REPORT.md`](docs/ROUND3_REPORT.md)).
- **Open-source libraries & models:** React 19, Vite 6, Express 4, Zod, Multer, `@huggingface/transformers` (`Xenova/whisper-tiny.en`), `ffmpeg-static`, `docx`, `jsPDF`, Lucide icons, Framer Motion, Tailwind CSS 4, Vitest, and Supertest, used under their respective open-source licenses; this repository is licensed under Apache License 2.0.
- **External runtime APIs & hosting:** Google Gemini API (`gemini-3.5-flash-lite` default), optional OpenAI & Anthropic adapters, Vercel (frontend hosting), and Render (API hosting).
- **Development AI tooling:** Team members used AI coding assistants alongside manual engineering to accelerate UI component structuring, refactoring, test generation, and documentation review; all architecture, core verification logic, test execution, and submission claims were reviewed, fixed, and verified directly by the team.

---

## License

Licensed under the [Apache License 2.0](LICENSE).

---

## Team

| Member | Contribution |
| --- | --- |
| [Aryan Sabasana](https://github.com/Aryansabasana) | UI, accessibility, routing, brief editor |
| [Manan Patel](https://github.com/patelmanan112) | LLM adapters, extraction prompts, local Whisper |
| [Kamlesh Chandela](https://github.com/kamleshchandela) | Backend API, quote verification, schemas, testing |