<div align="center">

# BriefReady

### Know what the client actually asked for, before you quote.

An evidence-backed scope studio for freelancers and small teams.
Paste a client message or record a discovery call, and get a draft brief where every confirmed requirement is tied to the client's own words.

**[Live demo](https://code-cracker.vercel.app/)** · **[Benchmark scorecard](docs/BENCHMARK_SCORECARD.md)**

Built by **Team Code Crackers** for the **TryHackingMe Hackathon**

<img src="docs/briefready-home.png" alt="BriefReady intake screen" width="100%" />

</div>

---

## Contents

- [The problem](#the-problem)
- [Our solution](#our-solution)
- [Try it in 2 minutes](#try-it-in-2-minutes)
- [What makes it different](#what-makes-it-different)
- [Features](#features)
- [How it works](#how-it-works)
- [Testing and benchmark](#testing-and-benchmark)
- [Privacy and security](#privacy-and-security)
- [Tech stack](#tech-stack)
- [Run it locally](#run-it-locally)
- [API](#api)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Team](#team)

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
npm test            # 73 tests in 10 files
npm run typecheck
npm run benchmark   # regenerates docs/BENCHMARK_SCORECARD.md
```

The 42-case regression suite covers vague requests (10 cases, including false-flag checks on `"clean energy"` and `"pay by cash or card"`), contradictions (8 cases), call transcripts (8 cases), and adversarial/negation cases (16 cases).

| Suite | Cases passed | Unsupported confirmations | Checklist confirmed-only |
| --- | --- | --- | --- |
| Local analyzer | 42/42 | 0% | 100% |
| Hallucination-stress harness | 42/42 | 0% | 100% |

The stress harness deliberately injects an invented requirement and checklist item into each response, to show that the verification layer removes them.

**What this does and does not show:** these are regression cases written by our team. They show that the safety rules hold on those inputs. They are not a measure of accuracy on unseen client messages, and the table does not include a live cloud model.

---

## Privacy and security

- **No server database.** The server does not store client text or audio. Uploads are held in memory; local audio decoding uses temporary files that are deleted after use.
- **Browser storage.** Signed-in and demo users have projects saved in this browser's `localStorage`. Guest projects are not saved. Clarification data also passes through `localStorage` and the link itself.
- **External providers.** With a Gemini or other cloud engine, including escalation from the default engine, client text or audio is sent to that provider. Choose **Local only** to avoid this. Browser-based live captions, where used, may be processed by the browser vendor.
- **No request logging.** Client wording and audio are not written to server logs.
- **Prompt injection.** Client text is wrapped as data for the model, and output must pass schema and quote checks.
- **Limits.** 32 KB JSON body, 10,000 characters, 10 MB audio, 20 requests per minute per IP.
- **Server-side keys** and security headers (`nosniff`, `X-Frame-Options: DENY`, `no-referrer`).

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

## API

`POST /api/analyze`

```bash
curl -X POST http://localhost:3001/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"text":"Build a website with a gallery ASAP.","strategy":"local-only"}'
```

For audio, send `multipart/form-data` with an `audio` file field. The response is a validated brief with findings, checklist, questions, contradictions, warnings and provider details.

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
docs/      Benchmark scorecard and UI screenshot
```

Main pages: `/` intake · `/project/:id` brief · `/project/:id/evidence` evidence · `/history` · `/client-answer` client view · `/benchmark` · `/login`

---

## Known limitations

- **Accounts are a browser-only demo.** They separate projects on one device. They are not secure authentication and do not sync between devices.
- **Client replies queue into the review panel automatically only within the same browser** (and never confirm scope without human review). Across devices, the client copies the return link and sends it back.
- **A matching quote proves the words exist, not that they were interpreted correctly.** Review every brief.
- **The local analyzer is rule-based** and is weaker than a cloud model on unusual phrasing.
- **Local speech-to-text is English only.**
- **Clarification links are not encrypted.** Anyone with the link can read what it contains.

## Roadmap

- **Agency integrations:** Slack, Linear and Notion export, with opt-in encrypted sync
- **Sign-off trail:** signed scope records and multi-stakeholder approvals
- **Wider evaluation:** scheduled benchmarks across providers on 100+ industry scenarios
- **Real authentication** and server-backed client replies

---

## Team

| Member | Contribution |
| --- | --- |
| [Aryan Sabasana](https://github.com/Aryansabasana) | UI, accessibility, routing, brief editor |
| [Manan Patel](https://github.com/patelmanan112) | LLM adapters, extraction prompts, local Whisper |
| [Kamlesh Chandela](https://github.com/kamleshchandela) | Backend API, quote verification, schemas, testing |