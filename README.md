# BriefReady

BriefReady is an evidence-backed project brief assistant for freelancers and small teams. It turns a single pasted client request into classified findings (`CONFIRMED`, `UNCLEAR`, `MISSING`), source-highlighted quotes, a confirmed-only deliverables checklist, and blocker-ranked clarifying questions.

## Features

- **Privacy & Provider Disclosure**: Warns users to remove passwords/secrets before submitting and displays which LLM provider will process the text.
- **Evidence-Grounded Findings**:
  - `CONFIRMED`: Explicit requirements backed by at least one exact verbatim quote.
  - `UNCLEAR`: Vague, subjective, or conflicting statements with every relevant passage quoted.
  - `MISSING`: Unsettled decisions marked `To be confirmed` with no invented quotes.
- **Quote Verification & Downgrade**: Backend verifies every quote appears verbatim in the input. If a `CONFIRMED` quote fails verification, the finding is downgraded to `UNCLEAR`, flagged for review, and excluded from the confirmed checklist.
- **Confirmed-Only Checklist & Ranked Questions**: Checklist items reference `CONFIRMED` finding IDs only; clarifying questions are ranked by how severely they block work.
- **Human Oversight**: Output is labeled as a draft requiring manual review; user-added or edited items are explicitly marked so they never look client-confirmed.
- **In-Memory Only**: No database, accounts, email integration, or automatic client messaging.

## Tech Stack

- **Frontend**: React (Vite), Tailwind CSS
- **Backend**: Node.js, Express (`POST /api/analyze`)
- **Validation**: Zod (`shared/schema.ts`)
- **LLM Adapters**: Server-side adapter pattern (`mock`, `openai`, `gemini`, `anthropic`)

## Setup & Run Steps

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment (optional)

By default, BriefReady uses the offline `mock` adapter so it runs without any API key.
To use a live provider, copy `.env.example` to `.env` and set `LLM_PROVIDER` and the corresponding API key:

```bash
cp .env.example .env
```

Supported values for `LLM_PROVIDER`:
- `mock` (default, no API key required)
- `openai` (requires `OPENAI_API_KEY`)
- `gemini` (requires `GEMINI_API_KEY`)
- `anthropic` (requires `ANTHROPIC_API_KEY`)

### 3. Run in development mode

Starts both the Express API (`http://localhost:3001`) and Vite dev server (`http://localhost:5173`):

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

### 4. Build and run in production mode

```bash
npm run build
NODE_ENV=production npm start
```

On Windows PowerShell:

```powershell
npm run build
$env:NODE_ENV="production"; npm start
```

## Running Tests & Typechecking

Run all unit and API integration tests (schema validation, quote checking, checklist rules, retry on malformed output, prompt injection handling, rate limiting, and no-logging checks):

```bash
npm test
```

Run TypeScript typechecking:

```bash
npm run typecheck
```
