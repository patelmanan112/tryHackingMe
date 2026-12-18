import { CheckCircle2, Gauge, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import scorecardData from "../data/benchmarkScorecard.json" with { type: "json" };

interface ScorecardRow {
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
  categoryBreakdown: Record<string, { total: number; passed: number }>;
  cases: Array<{
    id: string;
    category: string;
    title: string;
    passed: boolean;
    exactQuoteRate: number;
    unsupportedConfirmations: number;
    contradictionDetected: boolean;
    questionCount: number;
    durationMs: number;
  }>;
}

export function BenchmarkPage() {
  const scorecards = (scorecardData.scorecards ?? []) as ScorecardRow[];
  const primary = scorecards[0];

  return (
    <div className="space-y-6">
      <div className="paper-panel rounded-[16px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#166534]/20 bg-[#F0FDF4] px-3 py-1 font-mono text-[11px] font-medium text-[#166534]">
              <ShieldCheck size={13} aria-hidden="true" />
              <span>Round 3 Regression & Quality Harness</span>
            </div>
            <h1 className="mt-3 font-serif text-[28px] leading-tight text-[#1F1B16]">
              {primary ? `${primary.totalCases}-Case` : "Automated"} Benchmark Scorecard
            </h1>
            <p className="mt-1.5 text-[14px] text-[#5E554A]">
              Measures all {primary ? primary.totalCases : 51} regression cases on
              the offline{" "}
              <strong className="font-medium text-[#1F1B16]">
                Local Deterministic Analyzer
              </strong>{" "}
              and{" "}
              <strong className="font-medium text-[#1F1B16]">
                Hallucination-Stress Verification Harness
              </strong>{" "}
              (<code className="rounded bg-[#EFE9DF] px-1.5 py-0.5 font-mono text-[12px]">
                npm run benchmark
              </code>
              ), plus an 8-case{" "}
              <strong className="font-medium text-[#1F1B16]">
                Google Gemini API
              </strong>{" "}
              subset (<code className="rounded bg-[#EFE9DF] px-1.5 py-0.5 font-mono text-[12px]">
                --live-gemini
              </code>
              ). OpenAI and Anthropic are supported at runtime and excluded from
              this scorecard table.
            </p>
          </div>
          <Link
            to="/"
            className="btn-primary inline-flex h-10 items-center rounded-[8px] px-4 text-[13px] font-medium"
          >
            Back to Brief Studio
          </Link>
        </div>

        {primary && (
          <div className="mt-5 grid gap-3 sm:grid-cols-4">
            <div className="rounded-[12px] border border-[#1F1B16]/10 bg-[#FDFBF7] p-4">
              <p className="font-mono text-[11px] uppercase text-[#7B7266]">
                Overall Pass Rate
              </p>
              <p className="mt-1 text-[24px] font-semibold text-[#166534]">
                {primary.passedCases}/{primary.totalCases}
              </p>
            </div>
            <div className="rounded-[12px] border border-[#1F1B16]/10 bg-[#FDFBF7] p-4">
              <p className="font-mono text-[11px] uppercase text-[#7B7266]">
                Unsupported Confirmations
              </p>
              <p className="mt-1 text-[24px] font-semibold text-[#166534]">
                {primary.unsupportedConfirmationLeakagePct}%
              </p>
            </div>
            <div className="rounded-[12px] border border-[#1F1B16]/10 bg-[#FDFBF7] p-4">
              <p className="font-mono text-[11px] uppercase text-[#7B7266]">
                Contradiction Recall
              </p>
              <p className="mt-1 text-[24px] font-semibold text-[#1D4ED8]">
                {primary.contradictionRecallPct}%
              </p>
            </div>
            <div className="rounded-[12px] border border-[#1F1B16]/10 bg-[#FDFBF7] p-4">
              <p className="font-mono text-[11px] uppercase text-[#7B7266]">
                Avg Latency
              </p>
              <p className="mt-1 text-[24px] font-semibold text-[#1F1B16]">
                {primary.avgLatencyMs} ms
              </p>
            </div>
          </div>
        )}
      </div>

      <section className="paper-panel overflow-hidden rounded-[16px]">
        <div className="flex items-center gap-2 border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
          <Gauge size={16} className="text-[#1D4ED8]" aria-hidden="true" />
          <h2 className="text-[15px] font-medium text-[#1F1B16]">
            Multi-Suite Regression Matrix
          </h2>
        </div>
        <div className="overflow-x-auto bg-[#FDFBF7]">
          <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#1F1B16]/10 bg-[#F7F4EE] font-mono text-[11px] uppercase text-[#5E554A]">
                <th className="px-4 py-2.5">Suite</th>
                <th className="px-4 py-2.5">Passed</th>
                <th className="px-4 py-2.5">Verbatim Quote</th>
                <th className="px-4 py-2.5">Hallucination Leak</th>
                <th className="px-4 py-2.5">Checklist Rule</th>
                <th className="px-4 py-2.5">Contradictions</th>
                <th className="px-4 py-2.5">Prompt Safety</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F1B16]/[0.08]">
              {scorecards.map((row) => (
                <tr key={row.providerName}>
                  <td className="px-4 py-3 font-medium text-[#1F1B16]">
                    {row.providerName}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#166534]">
                    {row.passedCases}/{row.totalCases}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {row.exactQuotePrecisionPct}%
                  </td>
                  <td className="px-4 py-3 font-mono font-medium text-[#166534]">
                    {row.unsupportedConfirmationLeakagePct}%
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {row.checklistIntegrityPct}%
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {row.contradictionRecallPct}%
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {row.injectionSafetyPct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {primary && (
        <section className="paper-panel overflow-hidden rounded-[16px]">
          <div className="border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
            <h2 className="text-[15px] font-medium text-[#1F1B16]">
              All {primary.cases.length} Evaluated Benchmark Cases
            </h2>
          </div>
          <div className="grid gap-2.5 bg-[#FDFBF7] p-4 sm:grid-cols-2">
            {primary.cases.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-3 rounded-[10px] border border-[#1F1B16]/10 bg-white px-3.5 py-2.5"
              >
                <div>
                  <p className="font-mono text-[11px] uppercase text-[#7B7266]">
                    {c.id} · {c.category}
                  </p>
                  <p className="text-[13px] font-medium text-[#1F1B16]">
                    {c.title}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#5E554A]">
                    {c.questionCount} questions · {c.durationMs} ms
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-[6px] border border-[#166534]/20 bg-[#F0FDF4] px-2 py-0.5 font-mono text-[11px] text-[#166534]">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  {c.passed ? "PASS" : "CHECK"}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
