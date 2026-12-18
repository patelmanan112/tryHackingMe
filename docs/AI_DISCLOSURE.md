# AI, Tools, Templates and Reused Material

## AI inside the product

| Component | Used for | Where it runs |
|---|---|---|
| Google Gemini (default model: `gemini-3.5-flash-lite` + backup failover) | Optional analysis and audio transcription | Cloud, when selected or escalated |
| OpenAI and Anthropic adapters | Optional analysis (`LLM_PROVIDER=openai` / `anthropic`) | Cloud, when configured |
| `Xenova/whisper-tiny.en` (`@huggingface/transformers`) | Offline speech-to-text | Server, unless `DISABLE_LOCAL_WHISPER=true` |
| Rule-based local analyzer (`mockAdapter.ts`) | Default deterministic analysis without any API key | Server |

## AI assistance used to build the project

[FILL IN: list every AI coding or writing tool the team used (for example an IDE coding agent/assistant, autocomplete, or chatbot), what each was used for (UI components, refactoring, unit tests, documentation, QA), and which parts it touched. Be specific and honest. Hackathon Rules 6–7 require disclosure of significant AI-generated components.]

## Libraries and services

React 19, React Router 7, Vite 6, Tailwind CSS 4, Framer Motion, Lucide Icons, Express 4,
Multer 2, Zod 4, `docx`, `jsPDF`, `ffmpeg-static`, `@huggingface/transformers`, `wavefile`,
Vitest 5, Supertest, TypeScript 5. All used under their respective open-source licenses.
BriefReady is licensed under [Apache License 2.0](../LICENSE). Deployed frontend on Vercel and API on Render.

## Templates and reused code

[FILL IN: state whether any template, boilerplate, UI kit, or code from earlier hackathon rounds or external projects was reused. If none, write "None — built from scratch during the hackathon window."]

## Development window

Commit history in Git starts on `2026-12-10` (with 47+ tracked commits across `@patelmanan112`, `@Aryansabasana`, and `@kamleshchandela`).
[FILL IN: confirm this falls inside the official hackathon build window announced by the organizers, and note any research/planning done prior to `2026-12-10`.]
