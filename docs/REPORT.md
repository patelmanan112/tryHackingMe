# BriefReady: Project Report (Round 3)

Team Code Crackers, TryHackingMe Hackathon

- **Live Web App:** [https://code-cracker.vercel.app/](https://code-cracker.vercel.app/)
- **Live API Backend:** [https://tryhackingme.onrender.com/](https://tryhackingme.onrender.com/)
- **Repository:** [https://github.com/patelmanan112/tryHackingMe](https://github.com/patelmanan112/tryHackingMe) · **License:** [Apache-2.0](../LICENSE)
- **Printable PDF:** [BriefReady_Round3_Final_Submission.pdf](BriefReady_Round3_Final_Submission.pdf)

## 1. Problem

Freelancers and small teams receive project requests by chat or email, such as
"Build a modern website quickly." Such a request leaves out the pages, features,
content, deadline and definition of done. When a builder fills the gaps with
assumptions, the client and the builder expect different results. The usual
outcomes are rework, unpaid time, missed deadlines and disputes.

General AI chatbots can summarise a request, but they can also add requirements
the client never wrote, and those additions read as confidently as the real ones.
The need is a tool that separates what the client said from what they did not say.

Evidence: [FILL IN: summarise the Round 1 evidence, such as interviews,
surveys, or articles, with sources. Do not add figures you cannot cite.]

## 2. Users

| User | Need | Setting |
|---|---|---|
| Freelance developers and designers | Quote and scope accurately from a vague message | Solo, working from chat or email |
| Small agencies | Keep a record of what was agreed before work starts | Small team, several clients |
| Clients (secondary) | Answer a short list of questions without creating an account | Opens a link on any device |

## 3. Solution

BriefReady sorts every point in a request into three states:

- **CONFIRMED:** the client said it, and an exact quote backs it.
- **UNCLEAR:** the client said it, but it cannot be estimated yet (for example "ASAP", "modern", "simple").
- **MISSING:** the client never said it. No quote is invented. It is marked "To be confirmed".

Only CONFIRMED points can appear in the deliverables checklist. Everything else
becomes a question, ranked by how much it blocks the project. The brief is
editable, copyable and exportable, and is always labelled "Draft: manual review required".

Key design decisions:
1. The server checks quotes. A CONFIRMED point whose quote does not appear
   character for character on whole-word boundaries in the client text is downgraded to UNCLEAR.
2. Rules live in code (Zod schemas and clause-scoped negation checks), not only in the prompt.
3. It works without an API key through a local rule-based analyzer and local Whisper.
4. A person stays in charge. Client answers go to a Pending Review queue before anything updates scope.

## 4. Workflow

1. Paste a message or record or upload a call.
2. Audio is transcribed (local Whisper or cloud route when `DISABLE_LOCAL_WHISPER=true`).
3. The analyzer (local rules or a cloud model: Gemini, OpenAI, or Anthropic) proposes findings.
4. The server validates the output shape with Zod and verifies every quote and checklist title.
5. Contradictions and risks are detected across messages.
6. The user edits the brief and copies the ranked questions.
7. A `#fragment` clarification link goes to the client, who answers the questions without an account.
8. Answers wait in Pending Review. The user chooses Confirm (with optional wording edit), Exclude or Keep open.
9. A v1 to v2 diff shows what changed. The user exports Word (`.docx`), PDF (`.pdf`) or Markdown (`.md`).
10. Scope Lock checks later requests against the confirmed scope (`IN_SCOPE`, `CONFLICT`, `NEW_REQUEST`, `NEEDS_REVIEW`).

## 5. Technology

React 19, React Router 7, Vite 6, Tailwind CSS 4, Framer Motion on the front end.
Node.js, Express 4, Multer, Zod 4 on the back end. Google Gemini (`gemini-3.5-flash-lite` default
with `503`/`429` retry + backup model failover), OpenAI and Anthropic adapters, plus a local
rule-based analyzer and `Xenova/whisper-tiny.en` (`@huggingface/transformers`) with `ffmpeg-static`.
Word and PDF export with `docx` and `jsPDF` (dynamically imported on export). Vitest 5 and
Supertest for tests. Front end on Vercel, API on Render.

## 6. Impact

What the product is designed to change (these are design goals, not measured outcomes):
- Fewer assumptions go into quotes because every confirmed point is tied to the client's words.
- Questions reach the client before work starts instead of halfway through.
- A written record of confirmed scope and later changes supports fair discussion of extra work.

How we would measure it after launch:
- Share of briefs where the user sends the clarification questions.
- Share of questions the client answers.
- Number of scope changes caught by Scope Lock before work started.
- User-reported rework and disputes before and after use.

Measured so far in automated evaluation (2026-12-18):
- **51/51** regression cases pass on both the Local Analyzer and the Hallucination-Stress Verification Harness with **0%** unsupported confirmations.
- **8/8** cases pass on a live Google Gemini API subset (`--live-gemini`) with **0%** unsupported confirmations.
- These are team-written regression cases (plus one messy WhatsApp-style note and an INR/photo/product-count bakery case) and are not a measure of accuracy across arbitrary unseen real-world projects.
- [FILL IN: add user feedback results from `docs/USER_FEEDBACK.md` when available.]
