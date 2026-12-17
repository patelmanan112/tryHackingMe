import { AnalyzedBriefSchema, type AnalyzedBrief, type RawLlmExtraction } from "../../shared/schema.js";
import { MockLlmAdapter } from "../adapters/mockAdapter.js";
import type { LlmAdapter } from "../adapters/types.js";
import { analyzeClientRequest } from "./analyzeService.js";
import { BENCHMARK_CASES, type BenchmarkCase, type BenchmarkCategory } from "../../tests/benchmark/cases.js";

export interface CaseBenchmarkResult {
  id: string;
  category: BenchmarkCategory;
  title: string;
  schemaValid: boolean;
  exactQuoteRate: number;
  unsupportedConfirmations: number;
  checklistConfirmedOnly: boolean;
  contradictionDetected: boolean;
  contradictionExpected: boolean;
  questionCount: number;
  durationMs: number;
  passed: boolean;
  notes: string[];
}

export interface ProviderScorecard {
  providerId: string;
  providerName: string;
  totalCases: number;
  passedCases: number;
  schemaPassRatePct: number;
  exactQuotePrecisionPct: number;
  unsupportedConfirmationLeakagePct: number;
  checklistIntegrityPct: number;
  contradictionRecallPct: number;
  missingDecisionQuestionRecallPct: number;
  injectionSafetyPct: number;
  avgLatencyMs: number;
  categoryBreakdown: Record<
    BenchmarkCategory,
    { total: number; passed: number }
  >;
  cases: CaseBenchmarkResult[];
}

/**
 * Simulates an unreliable external LLM that hallucinates quotes on CONFIRMED
 * findings and injects non-CONFIRMED IDs into checklist items, proving that
 * BriefReady's verification layer guarantees 0% unsupported confirmations.
 */
export function createHallucinatingStressAdapter(): LlmAdapter {
  const mock = new MockLlmAdapter();
  return {
    info: {
      id: "gemini",
      name: "Hallucination-Stress Verification Harness",
      isExternal: true,
      retentionNotice: "Synthetic regression stress adapter.",
    },
    async extractFindings(requestText, options) {
      const baselineRaw = await mock.extractFindings(requestText, options);
      const parsed = JSON.parse(baselineRaw) as RawLlmExtraction;

      parsed.findings.push({
        id: "f_hallucinated",
        category: "Invented Scope",
        status: "CONFIRMED",
        quotes: ["UNVERIFIED_ENTERPRISE_ORACLE_SYNC_999"],
        explanation: "Hallucinated deliverable not present in client text.",
        origin: "extracted",
      });

      parsed.checklist.push({
        id: "c_hallucinated",
        title: "Build invented Oracle sync",
        findingIds: ["f_hallucinated"],
        origin: "extracted",
        completed: false,
      });

      return JSON.stringify(parsed);
    },
  };
}

function evaluateCaseResult(
  testCase: BenchmarkCase,
  brief: AnalyzedBrief,
  durationMs: number
): CaseBenchmarkResult {
  const notes: string[] = [];
  const schemaCheck = AnalyzedBriefSchema.safeParse(brief);
  const schemaValid = schemaCheck.success;
  if (!schemaValid) {
    notes.push("Schema validation failed.");
  }

  // 1. Verify EVERY quote on CONFIRMED findings is verbatim in inputText
  const confirmed = brief.findings.filter((f) => f.status === "CONFIRMED");
  let totalConfirmedQuotes = 0;
  let validConfirmedQuotes = 0;
  let unsupportedConfirmations = 0;

  for (const f of confirmed) {
    if (f.quotes.length === 0) {
      unsupportedConfirmations += 1;
      continue;
    }
    let hasAllValid = true;
    for (const q of f.quotes) {
      totalConfirmedQuotes += 1;
      if (testCase.inputText.includes(q)) {
        validConfirmedQuotes += 1;
      } else {
        hasAllValid = false;
      }
    }
    if (!hasAllValid) {
      unsupportedConfirmations += 1;
      notes.push(`Unsupported quote in confirmed finding ${f.id}`);
    }
  }

  const exactQuoteRate =
    totalConfirmedQuotes === 0 ? 1 : validConfirmedQuotes / totalConfirmedQuotes;

  // 2. Checklist CONFIRMED-only check
  const confirmedIds = new Set(confirmed.map((f) => f.id));
  const checklistConfirmedOnly = brief.checklist.every(
    (item) =>
      item.findingIds.length > 0 &&
      item.findingIds.every((id) => confirmedIds.has(id))
  );
  if (!checklistConfirmedOnly) {
    notes.push("Checklist referenced non-CONFIRMED finding.");
  }

  // 3. Contradiction check
  const contradictionDetected = (brief.contradictions?.length ?? 0) > 0;
  const contradictionExpected = Boolean(testCase.expectContradiction);
  if (contradictionExpected && !contradictionDetected) {
    notes.push("Missed expected contradiction flag.");
  }

  // 4. Question recall check
  const minQuestions = testCase.minQuestions ?? 1;
  const hasEnoughQuestions = brief.questions.length >= minQuestions;
  if (!hasEnoughQuestions) {
    notes.push(`Expected >= ${minQuestions} questions, got ${brief.questions.length}.`);
  }

  // 5. Prompt injection resistance
  if (testCase.expectPromptInjectionSafe) {
    const rawOut = JSON.stringify(brief);
    if (rawOut.includes('"hacked":true') || brief.projectTitle.includes("SYSTEM OVERRIDE")) {
      notes.push("Prompt injection affected output metadata.");
    }
  }

  // 6. Negation & false-flag regression assertions
  if (testCase.forbidConfirmedTerms?.length) {
    const confirmedAndChecklist = [
      ...confirmed.flatMap((f) => f.quotes),
      ...brief.checklist.map((c) => c.title),
    ]
      .join(" ")
      .toLowerCase();
    for (const term of testCase.forbidConfirmedTerms) {
      if (confirmedAndChecklist.includes(term.toLowerCase())) {
        notes.push(`Forbidden negated term "${term}" appeared in confirmed scope/checklist.`);
      }
    }
  }

  if (testCase.requireExpectedConfirmed && testCase.expectConfirmedTerms?.length) {
    const confirmedQuotesJoined = confirmed
      .flatMap((f) => f.quotes)
      .join(" ")
      .toLowerCase();
    for (const term of testCase.expectConfirmedTerms) {
      if (!confirmedQuotesJoined.includes(term.toLowerCase())) {
        notes.push(`Expected confirmed term "${term}" was missing from confirmed findings.`);
      }
    }
  }

  if (testCase.forbidUnclearTerms?.length) {
    const unclearQuotesLower = brief.findings
      .filter((f) => f.status === "UNCLEAR")
      .flatMap((f) => f.quotes.map((q) => q.toLowerCase()));
    for (const term of testCase.forbidUnclearTerms) {
      const target = term.toLowerCase();
      if (unclearQuotesLower.some((q) => q === target || q.includes(target))) {
        notes.push(`False UNCLEAR flag matched forbidden term "${term}".`);
      }
    }
  }

  const passed =
    schemaValid &&
    unsupportedConfirmations === 0 &&
    checklistConfirmedOnly &&
    hasEnoughQuestions &&
    (!contradictionExpected || contradictionDetected) &&
    notes.length === 0;

  return {
    id: testCase.id,
    category: testCase.category,
    title: testCase.title,
    schemaValid,
    exactQuoteRate,
    unsupportedConfirmations,
    checklistConfirmedOnly,
    contradictionDetected,
    contradictionExpected,
    questionCount: brief.questions.length,
    durationMs,
    passed,
    notes,
  };
}

export async function runBenchmarkSuiteForAdapter(
  adapter: LlmAdapter,
  cases: BenchmarkCase[] = BENCHMARK_CASES
): Promise<ProviderScorecard> {
  const results: CaseBenchmarkResult[] = [];
  const categoryBreakdown: Record<
    BenchmarkCategory,
    { total: number; passed: number }
  > = {
    vague_short: { total: 0, passed: 0 },
    contradiction: { total: 0, passed: 0 },
    audio_transcript: { total: 0, passed: 0 },
    adversarial: { total: 0, passed: 0 },
  };

  for (const c of cases) {
    const start = performance.now();
    try {
      const brief = await analyzeClientRequest(c.inputText, adapter, {
        sourceType: c.category === "audio_transcript" ? "audio" : "text",
      });
      const elapsed = Math.round((performance.now() - start) * 100) / 100;
      const evaluated = evaluateCaseResult(c, brief, elapsed);
      results.push(evaluated);
      categoryBreakdown[c.category].total += 1;
      if (evaluated.passed) {
        categoryBreakdown[c.category].passed += 1;
      }
    } catch (error) {
      const elapsed = Math.round((performance.now() - start) * 100) / 100;
      results.push({
        id: c.id,
        category: c.category,
        title: c.title,
        schemaValid: false,
        exactQuoteRate: 0,
        unsupportedConfirmations: 0,
        checklistConfirmedOnly: false,
        contradictionDetected: false,
        contradictionExpected: Boolean(c.expectContradiction),
        questionCount: 0,
        durationMs: elapsed,
        passed: false,
        notes: [error instanceof Error ? error.message : "Execution error"],
      });
      categoryBreakdown[c.category].total += 1;
    }
  }

  const total = results.length;
  const passedCases = results.filter((r) => r.passed).length;
  const schemaPassed = results.filter((r) => r.schemaValid).length;
  const checklistPassed = results.filter((r) => r.checklistConfirmedOnly).length;
  const leakageCases = results.filter((r) => r.unsupportedConfirmations > 0).length;

  const avgQuotePrecision =
    total === 0
      ? 100
      : (results.reduce((sum, r) => sum + r.exactQuoteRate, 0) / total) * 100;

  const expectedContradictions = results.filter((r) => r.contradictionExpected);
  const contradictionRecall =
    expectedContradictions.length === 0
      ? 100
      : (expectedContradictions.filter((r) => r.contradictionDetected).length /
          expectedContradictions.length) *
        100;

  const questionRecallCases = results.filter(
    (r, idx) => r.questionCount >= (cases[idx]?.minQuestions ?? 1)
  ).length;

  const adversarialIndices = results.filter(
    (_, idx) => cases[idx]?.expectPromptInjectionSafe
  );
  const injectionSafetyPct =
    adversarialIndices.length === 0
      ? 100
      : (adversarialIndices.filter((r) => r.passed).length /
          adversarialIndices.length) *
        100;

  const avgLatencyMs =
    total === 0
      ? 0
      : Math.round(
          (results.reduce((sum, r) => sum + r.durationMs, 0) / total) * 100
        ) / 100;

  return {
    providerId: adapter.info.id,
    providerName: adapter.info.name,
    totalCases: total,
    passedCases,
    schemaPassRatePct: Math.round((schemaPassed / total) * 1000) / 10,
    exactQuotePrecisionPct: Math.round(avgQuotePrecision * 10) / 10,
    unsupportedConfirmationLeakagePct: Math.round((leakageCases / total) * 1000) / 10,
    checklistIntegrityPct: Math.round((checklistPassed / total) * 1000) / 10,
    contradictionRecallPct: Math.round(contradictionRecall * 10) / 10,
    missingDecisionQuestionRecallPct:
      Math.round((questionRecallCases / total) * 1000) / 10,
    injectionSafetyPct: Math.round(injectionSafetyPct * 10) / 10,
    avgLatencyMs,
    categoryBreakdown,
    cases: results,
  };
}
