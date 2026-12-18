# Testing Evidence and Changes During Development

## How to reproduce

```bash
npm ci
npm test                        # unit, API, UI SSR, and benchmark tests (81 tests in 10 files)
npm run typecheck
npm run build
npm run benchmark               # regenerates docs/BENCHMARK_SCORECARD.md (51 local + stress cases)
npm run benchmark -- --live-gemini  # adds 8-case Google Gemini API subset when GEMINI_API_KEY is set
npm run smoke:live https://tryhackingme.onrender.com  # checks /api/health, /api/analyze, and 413 oversized handling
```

## Results at submission (2026-12-18)

- **Vitest suite (`npm test`):** **81 passed / 81** across **10 test files** (`0` failed, `0` skipped)
  - `tests/api.test.ts`: 27 passed (intake validation, prompt-injection safety, rate limiting & `TRUST_PROXY`, `503` failover, health check, multi-currency INR/`$500` budget, photo responsibility, numeric quantities)
  - `tests/round3Features.test.ts`: 11 passed (`#fragment` links, human-gated review queue, Q-line exclusion, `.docx`/`.pdf` exports)
  - `tests/quoteChecker.test.ts`: 10 passed (Unicode whole-word quote verification, checklist term checks, negation boundaries)
  - `tests/uiUtils.test.ts`: 9 passed (highlighting, Markdown formatting, ARIA tabs, `BackendWakeBanner`, guest/history isolation)
  - `tests/projectHistory.test.ts`: 7 passed (follow-up preservation, pending-answer analyzer exclusion)
  - `tests/schema.test.ts`: 7 passed (Zod invariants preventing unconfirmed checklist items)
  - `tests/changeRequestCheck.test.ts`: 4 passed (Scope Lock snapshot & `IN_SCOPE`/`CONFLICT`/`NEW_REQUEST`/`NEEDS_REVIEW`)
  - `tests/authStorage.test.ts`: 3 passed (Demo/registered browser workspace isolation)
  - `tests/benchmark.test.ts`: 2 passed (51/51 Local + 51/51 Hallucination-Stress harness with 0% leakage)
  - `tests/localWhisper.test.ts`: 1 passed (`ffmpeg-static` 16 kHz mono Float32 PCM decoding)
- **Typecheck (`npm run typecheck`):** `0` errors
- **Production build (`npm run build`):** Passed cleanly; Rollup `manualChunks` split main entry bundle from `815.70 kB` down to `83.07 kB` (`gzip: 24.21 kB`) with zero >500 kB chunk warnings
- **Regression Benchmark (`npm run benchmark -- --live-gemini`):**
  - `Local Analyzer + Whisper (Offline)`: **51/51 passed**, 0% unsupported confirmations, 2.32 ms avg latency
  - `Hallucination-Stress Verification Harness`: **51/51 passed**, 0% unsupported confirmations, 0.56 ms avg latency
  - `Google Gemini API` (8-case subset, measured 2026-12-18): **8/8 passed**, 0% unsupported confirmations, 23,077.23 ms avg latency

## What the tests cover

- Quote verification (`containsExactWholePhrase`) and Unicode word boundaries (`"app"` inside `"happy"` rejected; unverified checklist words flagged)
- Clause-scoped negation (`no`, `not`, `don’t need` with curly apostrophes, comma/`or` lists, `skip`/`exclude`/`leave out`, post-item negation, `not only X but also Y`, non-negation phrases like `no rush`/`no later than`, and hesitant/ambiguous negation)
- Zod schema invariants (a checklist item may only reference a `CONFIRMED` finding)
- API limits, `TRUST_PROXY` per-IP rate limiting, HTTP `400`/`413`/`422`/`429`/`503` error handling, and Gemini `503` failover
- Audio decoding (`ffmpeg-static` -> 16 kHz mono Float32 PCM) and local Whisper error paths
- Clarification `#fragment` links, human-gated **Pending Review** cards (never auto-confirming or leaking into analyzer re-runs), Scope Diff tracking, Scope Lock + Change Request Check, `.docx`/`.pdf` exports, and budget/responsibility/quantity extraction

## What the tests do not show

The 51 benchmark cases are team-written regression tests (plus unseen WhatsApp-style and INR/responsibility cases) and do not prove general accuracy on every client industry. OpenAI and Anthropic adapters are unit-tested (`tests/api.test.ts`), while live cloud accuracy was measured only on the 8-case Google Gemini API subset on `2026-12-18` (not on OpenAI or Anthropic live endpoints).

## Reliability improvements and changes made during development

From `git log --oneline`:
- **Quote verification hardened (`91224e4`, `3d9f412`):** Unicode-aware whole-word boundary matching, unverified checklist term stripping, main-word representation guard.
- **Negation & false-flag fixes (`dd0542c`, `27f8216`, `3d9f412`, `d23c6fd`, `f3d8e2c`):** Clause-scoped negation, comma/`or` lists, curly apostrophes, `skip`/`exclude`, ambiguous negation flagging, preserving `"clean energy"` and `"pay by cash or card"`.
- **Human-gated clarification & thread isolation (`b16b614`, `fd1b424`, `aab555d`, `4bd0d2e`, `a35ad00`):** Pending Review queue replacing auto-confirm, excluding `"Q:"` prompts and unreviewed answers from re-analysis, Scope Lock & Change Request Check.
- **Provider resilience & server hygiene (`8ee8285`, `a9cf9cc`, `fecf94b`):** `TRUST_PROXY` rate limiting, `/api/health`, Gemini `503` retry/model failover, and `scripts/smokeLive.ts` live smoke script.
- **Bundle, UI & accessibility polish (`0bd2edd`, `c3b99d7`, `fd2bb2c`, `873cd96`, `fecf94b`):** Route lazy loading, dynamic `docx`/`jsPDF` imports, Rollup `manualChunks`, mobile `390px` zero-overflow fixes, `:focus-visible` outlines, WCAG AA `#92400E` badge contrast, ARIA tabpanel semantics.
- **Final analyzer review fixes (`35bf76d`):** INR/rupee/Rs/lakh/euro/USD budgets, stray trailing comma removal (`$500` instead of `$500,`), client content ownership confirmation, and numeric scope quantity constraints (`20 products`, `5 pages`, `100 users`).
