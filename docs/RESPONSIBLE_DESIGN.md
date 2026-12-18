# Privacy, Security, Accessibility and Responsible Design

## Privacy
- **No server database.** Client text and audio are not stored on the server. Uploads are held in memory. Temporary files used for local audio decoding are deleted after use.
- **Browser-local workspaces.** Signed-in and demo projects are stored in the browser's `localStorage` on that device (`usr_*`). Guest projects stay in memory only and are not saved across reloads.
- **Fragment-only clarification links (`#s=` and `#r=`).** Clarification links carry their payload in the URL fragment after `#`, so the payload is not sent to the web server or written to HTTP server access logs or `Referer` headers. Links are not encrypted: anyone holding a link can decode its contents.
- **External AI engines & captions.** If a cloud engine is used (including automatic escalation in `Local → Cloud`), the client text or audio is sent to that provider. **Local only** sends nothing to an external AI provider and disables browser vendor live mic captions. The interface labels the source of every brief.
- **No request logging.** Client wording and audio are not written to server logs.

## Security
- **Request limits:** 32 KB JSON body, 10,000 characters of text, 10 MB audio, 20 requests per minute per IP (`TRUST_PROXY` configures trusted proxy hop count, default `0`).
- **Security headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- **Server-side keys & CORS:** API keys stay on the server. `CORS_ORIGIN` restricts allowed origins in production.
- **Prompt injection guardrails:** Client text is wrapped inside `<client_request_data>` tags and passed as data, and every model output must pass Zod schema validation and verbatim quote verification (`server/validation/quoteChecker.ts`). A model instruction hidden in a client message cannot confirm a requirement without a matching quote in the input.
- **Known gap:** Accounts are a browser-only demo (`localStorage`) and are not encrypted or server-authenticated production security.

## Accessibility
Designed with WCAG 2.2 AA in mind. **Not formally audited.**

### What we checked and fixed in the codebase
- **Semantics & ARIA (`203` `aria-*` / `role=` attributes across `client/src/`):** Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section>`), explicit `<label htmlFor=...>` bindings across forms, ARIA `role="tablist"` / `aria-controls` / `role="tabpanel"` on `BriefEditor`, `aria-pressed` toggles on intake strategy/mode/rating buttons, and accessible icon-button labels (e.g. `aria-label="Register"`, `aria-label="Close popup"`).
- **Keyboard focus & shortcuts:** `:focus-visible` `2px solid #1D4ED8` outline preserved on inputs, textareas, buttons, and tabs (removing `focus:outline-none` overrides on intake and editor inputs), `Ctrl+Enter` form submit on intake, and `Escape` key closing on the `ClarifyPage` confirmation modal.
- **Contrast & non-color status badges:** Upgraded `UNCLEAR` badge/mark contrast from `#B45309` to `#92400E` on `#FFFBEB` (`~6.9:1`) and `#FEF3C7` (`~6.25:1`) alongside `#166534` on `#F0FDF4` (`CONFIRMED`) and `#B91C1C` on `#FEF2F2` (`MISSING`). Every status indicator on intake proof cards and evidence findings pairs color with explicit text labels and distinct Lucide icons (`Check`, `AlertCircle`, `HelpCircle`).
- **Live regions & reduced motion:** `aria-live="polite"` / `role="status"` regions announce backend wake-up banners (`BackendWakeBanner`), analysis progress, clipboard/export confirmations, and client form submissions. Framer Motion animations are wrapped globally in `<MotionConfig reducedMotion="user">` in `client/src/App.tsx`.
- **Responsive layout:** Verified at desktop (`1280×800`) and mobile (`390×844`) with zero horizontal overflow (`375.2px <= 390px` across all tabs).

### What we could not formally check yet
- [FILL IN after any manual accessibility run: keyboard-only full end-to-end walkthrough across every tab, screen reader testing (NVDA / VoiceOver / Narrator), and an automated axe-core / Lighthouse Accessibility report with scores and fixes.]

Known limits: local speech-to-text is English only (`Xenova/whisper-tiny.en`); live captions depend on the user's browser Web Speech API; recording audio requires microphone permission.

## Human oversight
- Every brief is labelled **"Draft · manual review required"**.
- Team edits carry `origin: "user"` so they cannot pass as client confirmation.
- Client answers go to **Pending Review**. Nothing is confirmed or excluded automatically until a team member clicks Confirm, Exclude, or Keep open.
- A matching quote proves the words exist in the message, not that they were understood correctly. The user must review every brief before quoting.

## Fairness and misuse
- The tool does not rate, score, or profile clients or people. It extracts and checks scope statements only.
- The local analyzer is deterministic/rule-based and can miss unusual phrasing. When unsure, it asks a clarifying question instead of assuming scope.
- Do not paste secrets or confidential material unless using **Local only** (or an approved provider agreement).
