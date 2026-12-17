import { AlertTriangle, ShieldAlert } from "lucide-react";
import type { ContradictionFlag, ContradictionSeverity } from "../../../shared/schema.js";

interface ContradictionsPanelProps {
  contradictions: ContradictionFlag[];
  selectedContradictionId: string | null;
  onSelectContradiction: (id: string) => void;
}

const SEVERITY_BADGE: Record<ContradictionSeverity, string> = {
  critical: "border-[#B91C1C]/30 bg-[#FEF2F2] text-[#B91C1C]",
  high: "border-[#B45309]/30 bg-[#FFFBEB] text-[#B45309]",
  medium: "border-[#1D4ED8]/25 bg-[#EFF6FF] text-[#1D4ED8]",
};

export function ContradictionsPanel({
  contradictions,
  selectedContradictionId,
  onSelectContradiction,
}: ContradictionsPanelProps) {
  if (contradictions.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="contradictions-heading"
      className="paper-panel overflow-hidden rounded-[16px] border-[#B45309]/25"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B45309]/15 bg-[#FFFBEB]/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldAlert
            size={17}
            strokeWidth={1.75}
            className="text-[#B45309]"
            aria-hidden="true"
          />
          <div>
            <h2
              id="contradictions-heading"
              className="text-[15px] font-medium text-[#1F1B16]"
            >
              Contradictions & hidden estimation risks ({contradictions.length})
            </h2>
            <p className="text-[12px] text-[#7B7266]">
              Click any flag to highlight both conflicting quotes in the client thread
            </p>
          </div>
        </div>
      </div>

      <div className="divide-y divide-[#1F1B16]/[0.08]">
        {contradictions.map((flag) => {
          const isSelected = selectedContradictionId === flag.id;
          return (
            <button
              key={flag.id}
              type="button"
              onClick={() => onSelectContradiction(flag.id)}
              className={`block w-full px-4 py-3.5 text-left transition-colors ${
                isSelected ? "bg-[#FEF3C7]/45" : "bg-[#FDFBF7] hover:bg-[#FAF6EE]"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium uppercase ${SEVERITY_BADGE[flag.severity]}`}
                >
                  <AlertTriangle size={12} strokeWidth={1.75} aria-hidden="true" />
                  {flag.severity}
                </span>
                <span className="rounded-[6px] border border-[#1F1B16]/10 bg-[#F7F4EE] px-2 py-0.5 font-mono text-[11px] text-[#5E554A]">
                  {flag.category}
                </span>
              </div>

              <p className="mt-2 text-[14px] font-medium text-[#1F1B16]">
                {flag.title}
              </p>
              <p className="mt-1 text-[13px] leading-relaxed text-[#5E554A]">
                {flag.explanation}
              </p>

              {flag.quotes.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {flag.quotes.map((quote, qIdx) => (
                    <span
                      key={qIdx}
                      className="rounded-[6px] border border-[#B45309]/25 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[11px] text-[#92400E]"
                    >
                      “{quote}”
                    </span>
                  ))}
                </div>
              )}

              <p className="mt-2.5 text-[12px] text-[#1F1B16]">
                <span className="font-medium text-[#1D4ED8]">Mitigation:</span>{" "}
                {flag.recommendation}
              </p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
