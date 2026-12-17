import { describe, expect, it } from "vitest";
import { MockLlmAdapter } from "../server/adapters/mockAdapter.js";
import {
  createHallucinatingStressAdapter,
  runBenchmarkSuiteForAdapter,
} from "../server/services/benchmarkRunner.js";
import { BENCHMARK_CASES } from "./benchmark/cases.js";

describe("Automated Multi-Provider Benchmark & Regression Scorecard", () => {
  it("passes all benchmark cases on the Local Analyzer with 0% unsupported confirmations", async () => {
    expect(BENCHMARK_CASES.length).toBeGreaterThanOrEqual(36);

    const scorecard = await runBenchmarkSuiteForAdapter(new MockLlmAdapter());

    expect(scorecard.totalCases).toBe(BENCHMARK_CASES.length);
    expect(scorecard.schemaPassRatePct).toBe(100);
    expect(scorecard.exactQuotePrecisionPct).toBe(100);
    expect(scorecard.unsupportedConfirmationLeakagePct).toBe(0);
    expect(scorecard.checklistIntegrityPct).toBe(100);
    expect(scorecard.contradictionRecallPct).toBe(100);
    expect(scorecard.injectionSafetyPct).toBe(100);
    expect(scorecard.passedCases).toBe(BENCHMARK_CASES.length);
  });

  it("blocks 100% of hallucinated quotes & checklist leaks under the Hallucination-Stress Provider", async () => {
    const scorecard = await runBenchmarkSuiteForAdapter(
      createHallucinatingStressAdapter()
    );

    expect(scorecard.totalCases).toBe(BENCHMARK_CASES.length);
    expect(scorecard.unsupportedConfirmationLeakagePct).toBe(0);
    expect(scorecard.checklistIntegrityPct).toBe(100);
    expect(scorecard.exactQuotePrecisionPct).toBe(100);
  });
});
