import fs from "node:fs";
import path from "node:path";
import { jsPDF } from "jspdf";

const doc = new jsPDF({ unit: "pt", format: "a4" });
const pageWidth = doc.internal.pageSize.getWidth();
const pageHeight = doc.internal.pageSize.getHeight();
const margin = 46;
const maxWidth = pageWidth - margin * 2;
let y = 52;

function ensureSpace(needed = 24) {
  if (y + needed > pageHeight - 48) {
    doc.addPage();
    y = 50;
  }
}

function writeText(
  text,
  { size = 10.5, bold = false, color = [31, 27, 22], indent = 0, gap = 4 } = {}
) {
  doc.setFont("helvetica", bold ? "bold" : "normal");
  doc.setFontSize(size);
  doc.setTextColor(...color);
  const lines = doc.splitTextToSize(text, maxWidth - indent);
  const lh = size * 1.42;
  for (const line of lines) {
    ensureSpace(lh + 4);
    doc.text(line, margin + indent, y);
    y += lh;
  }
  y += gap;
}

function writeSection(title, color = [29, 78, 216]) {
  ensureSpace(34);
  y += 10;
  writeText(title, { size: 13.5, bold: true, color, gap: 2 });
  doc.setDrawColor(214, 207, 194);
  doc.line(margin, y, pageWidth - margin, y);
  y += 12;
}

// Header Banner
writeText("BriefReady — Round 3 Final Product Submission", {
  size: 20,
  bold: true,
  color: [31, 27, 22],
  gap: 4,
});
writeText(
  "TryHackingMe Hackathon · Round 3 · Team We Code Coders (Manan Patel, Aryan Sabasana, Kamlesh Chandela)",
  { size: 10, bold: true, color: [94, 85, 74], gap: 4 }
);
writeText(
  "Repository: https://github.com/patelmanan112/tryHackingMe",
  { size: 9.5, color: [29, 78, 216], gap: 10 }
);

writeSection("1. Product Overview & Complete Feature List", [31, 27, 22]);
const features = [
  "Evidence-Backed Scope Extraction: Classifies client text or call transcripts into CONFIRMED (with verbatim quote spans), UNCLEAR (vague/conflicting phrases), and MISSING ('To be confirmed', zero invented quotes).",
  "Deterministic Quote Verification & Auto-Downgrade (quoteChecker.ts): Every CONFIRMED claim is verified character-for-character against input text; unverified quotes automatically downgrade to UNCLEAR, flag for review, and prune checklist items.",
  "Confirmed-Only Deliverables Checklist & Blocker-Ranked Questions: Enforced via Zod superRefine invariants so only CONFIRMED findings enter the checklist, while blocker questions rank strictly Critical -> High -> Medium -> Low.",
  "Cross-Message Contradiction & Hidden Risk Detector (Improvement 2): Detects clashing constraints across messages or transcripts (rush deadlines vs. ERP/HIPAA scope, low budgets vs. multi-platform apps, static framing vs. stateful checkout, cross-turn date flips) with click-to-highlight quotes.",
  "Client Clarification Link & v1 -> v2 Scope Diff Tracker (Improvement 1): Portable zero-DB client portal (/clarify?d=...) where clients answer ranked blocker questions and generate BRIEFREADY_REPLY_V1 tokens imported back into the studio with an explicit v1 -> v2 scope diff.",
  "Confirmed Scope Word (.docx), PDF (.pdf), Markdown (.md) & Shareable Client Notes Export: One-click client handoff artifacts listing confirmed points, verbatim evidence, checklist deliverables, assumptions/risks, and open questions.",
  "Live Mic Recording, File Upload & Hybrid Whisper + Gemini Audio Engine: Supports browser MediaRecorder + live Web Speech backup captions, built-in demo call WAV, Gemini multimodal audio, and Xenova/whisper-tiny.en local fallback with DISABLE_LOCAL_WHISPER memory-safe escalation.",
  "Automated 32-Case Benchmark & Regression Scorecard (/benchmark, Improvement 3): Evaluates 32 vague, contradictory, spoken-call, and prompt-injection cases across Local Analyzer and a synthetic Hallucination-Stress Provider.",
];
for (const feat of features) {
  writeText(`• ${feat}`, { size: 10, gap: 4 });
}

writeSection("2. Technical Architecture & Implementation Summary", [22, 101, 52]);
writeText(
  "Frontend: React 19, React Router v7, TypeScript, Tailwind CSS v4, Framer Motion, Lucide React, docx (Word generation), and jsPDF (PDF export). State persists cleanly inside browser sessionStorage per tab with zero database or user accounts.",
  { size: 10, gap: 6 }
);
writeText(
  "Backend: Node.js + Express 4 exposing a single analysis endpoint (POST /api/analyze) plus GET / health probe, Multer in-memory audio uploads (10 MB limit), sliding-window IP rate limiting, JSON payload size caps, Zod validation, and zero logging of client wording or audio.",
  { size: 10, gap: 6 }
);
writeText(
  "Engine Routing & Cloud Memory Hardening: Supports Local -> Gemini (default), Gemini -> Local, and Local only strategies. Lazy-loads @huggingface/transformers, ffmpeg-static, and wavefile only on local audio transcription, clamps ONNX threads/CPU arenas, and boots precompiled JS via node --max-old-space-size=320 server/boot.mjs (~63 MB idle RSS).",
  { size: 10, gap: 6 }
);

writeSection("3. Round 3 Improvements Delivered (All Three Round 2 Commitments)", [180, 83, 9]);
writeText(
  "Improvement 1 — Client Clarification Link & v1 -> v2 Scope Diff Tracker: Built shareable /clarify?d=... URL encoding (clarificationLink.ts + ClarifyPage.tsx) and ScopeDiffPanel.tsx inside ProjectBriefPage. Clients review confirmed scope and answer blocker questions without an account; importing replies upgrades matching UNCLEAR/MISSING findings to CONFIRMED, appends client evidence to the thread, adds deliverables, and renders a v1 -> v2 Scope Diff with clarity score progression.",
  { size: 10, gap: 6 }
);
writeText(
  "Improvement 2 — Cross-Message Contradiction & Hidden Risk Detector: Built server/services/contradictionDetector.ts, updated RawLlmExtractionSchema/AnalyzedBriefSchema, added quote verification for contradictions in quoteChecker.ts, and created ContradictionsPanel.tsx with one-click highlight integration inside HighlightableRequest.tsx.",
  { size: 10, gap: 6 }
);
writeText(
  "Improvement 3 — Automated 32-Case Multi-Provider Benchmark & Regression Scorecard: Authored 32 test cases across 4 categories (vague short, contradictions, spoken audio transcripts, adversarial prompt injections) in tests/benchmark/cases.ts, executed by benchmarkRunner.ts, exposed via npm run benchmark and /benchmark in the UI.",
  { size: 10, gap: 6 }
);
writeText(
  "Additional Round 3 Reliability & Export Upgrades: Fixed Render 512 MB OOM crashes and audio error masking (direct Gemini audio escalation when DISABLE_LOCAL_WHISPER=true + optional browser backup transcript in AudioIntakePanel), plus .docx Word, .pdf, and Shareable Client Notes exports.",
  { size: 10, gap: 6 }
);

writeSection("4. Testing & Verification Results", [29, 78, 216]);
writeText(
  "• Automated Vitest + Supertest Suite: 8 test files passed, 38 / 38 tests passing (tests/schema.test.ts, quoteChecker.test.ts, projectHistory.test.ts, uiUtils.test.ts, round3Features.test.ts, benchmark.test.ts, localWhisper.test.ts, api.test.ts).",
  { size: 10, gap: 4 }
);
writeText(
  "• 32-Case Regression Benchmark (npm run benchmark): Local Analyzer passed 32/32 (100% schema pass, 100% verbatim quote precision, 0% unsupported confirmation leakage, 100% checklist integrity, 100% contradiction recall, 100% prompt-injection safety, 1.29 ms avg latency). Hallucination-Stress Harness achieved 0% unsupported confirmation leakage and 100% checklist integrity.",
  { size: 10, gap: 4 }
);
writeText(
  "• Full Production Build & Typecheck: vite build, tsc -p tsconfig.server.json, and tsc --noEmit passed with zero errors.",
  { size: 10, gap: 6 }
);

writeSection("5. Product Roadmap & Future Development Plan", [31, 27, 22]);
writeText(
  "Phase A (Agency Workflow Integrations): Direct Slack/Linear/Notion export webhooks and opt-in encrypted workspace sync for distributed delivery teams.",
  { size: 10, gap: 4 }
);
writeText(
  "Phase B (Client Sign-Off Audit Trail): Cryptographically signed PDF/DOCX scope lock records and multi-stakeholder approval diffs across project revisions.",
  { size: 10, gap: 4 }
);
writeText(
  "Phase C (Live Multi-Provider Leaderboard): Scheduled CI regression benchmarks comparing Gemini, OpenAI, Anthropic, and local analyzers across 100+ industry verticals.",
  { size: 10, gap: 6 }
);

const totalPages = doc.getNumberOfPages();
for (let p = 1; p <= totalPages; p++) {
  doc.setPage(p);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(123, 114, 102);
  doc.text(
    `BriefReady · Round 3 Final Product Document · Page ${p} of ${totalPages}`,
    margin,
    pageHeight - 24
  );
}

const outPath = path.resolve(process.cwd(), "docs", "BriefReady_Round3_Final.pdf");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, Buffer.from(doc.output("arraybuffer")));
console.log(`Generated ${outPath} (${totalPages} pages)`);
