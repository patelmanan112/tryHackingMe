import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { GeminiLlmAdapter } from "../server/adapters/geminiAdapter.js";
import { MockLlmAdapter } from "../server/adapters/mockAdapter.js";
import {
  createHallucinatingStressAdapter,
  runBenchmarkSuiteForAdapter,
  type ProviderScorecard,
} from "../server/services/benchmarkRunner.js";
import { BENCHMARK_CASES } from "../tests/benchmark/cases.js";

function renderMarkdownScorecard(scorecards: ProviderScorecard[]): string {
  const lines: string[] = [
    `# BriefReady ${BENCHMARK_CASES.length}-Case Automated Benchmark & Regression Scorecard`,
    "",
    `Generated: ${new Date().toISOString()} · Cases evaluated per suite: **${BENCHMARK_CASES.length}** (vague short, contradictory multi-turn, audio call transcripts, adversarial prompt injections).`,
    "",
    "## Provider Comparison Summary",
    "",
    "| Engine / Suite | Cases Passed | Schema Pass | Verbatim Quote Precision | Unsupported Confirmation Leakage | Checklist Confirmed-Only | Contradiction Recall | Blocker Question Recall | Prompt-Injection Safety | Avg Latency |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];

  for (const s of scorecards) {
    lines.push(
      `| ${s.providerName} | ${s.passedCases}/${s.totalCases} | ${s.schemaPassRatePct}% | ${s.exactQuotePrecisionPct}% | **${s.unsupportedConfirmationLeakagePct}%** | ${s.checklistIntegrityPct}% | ${s.contradictionRecallPct}% | ${s.missingDecisionQuestionRecallPct}% | ${s.injectionSafetyPct}% | ${s.avgLatencyMs} ms |`
    );
  }

  lines.push("", "## Category Breakdown (Local Deterministic Analyzer)", "");
  const primary = scorecards[0];
  if (primary) {
    lines.push("| Category | Passed | Total |", "| --- | --- | --- |");
    for (const [cat, stats] of Object.entries(primary.categoryBreakdown)) {
      lines.push(`| ${cat} | ${stats.passed} | ${stats.total} |`);
    }
  }

  return `${lines.join("\n")}\n`;
}

async function main() {
  const includeLiveGemini = process.argv.includes("--live-gemini");
  const scorecards: ProviderScorecard[] = [];

  scorecards.push(await runBenchmarkSuiteForAdapter(new MockLlmAdapter()));
  scorecards.push(
    await runBenchmarkSuiteForAdapter(createHallucinatingStressAdapter())
  );

  if (includeLiveGemini && process.env.GEMINI_API_KEY?.trim()) {
    scorecards.push(
      await runBenchmarkSuiteForAdapter(
        new GeminiLlmAdapter(),
        BENCHMARK_CASES.slice(0, 8)
      )
    );
  }

  const md = renderMarkdownScorecard(scorecards);
  const docsPath = path.resolve(process.cwd(), "docs", "BENCHMARK_SCORECARD.md");
  fs.mkdirSync(path.dirname(docsPath), { recursive: true });
  fs.writeFileSync(docsPath, md, "utf8");

  const clientJsonPath = path.resolve(
    process.cwd(),
    "client",
    "src",
    "data",
    "benchmarkScorecard.json"
  );
  fs.mkdirSync(path.dirname(clientJsonPath), { recursive: true });
  fs.writeFileSync(
    clientJsonPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), scorecards }, null, 2),
    "utf8"
  );

  console.log(md);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
