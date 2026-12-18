import { X } from "lucide-react";
import type { ContradictionFlag, Finding, SourceType } from "../../../shared/schema.js";
import { buildHighlightedSegments } from "../utils/highlightQuotes.js";

interface HighlightableRequestProps {
  originalText: string;
  sourceType?: SourceType;
  selectedFinding: Finding | null;
  selectedContradiction?: ContradictionFlag | null;
  onClearSelection: () => void;
}

export function HighlightableRequest({
  originalText,
  sourceType = "text",
  selectedFinding,
  selectedContradiction = null,
  onClearSelection,
}: HighlightableRequestProps) {
  const activeQuotes = selectedContradiction
    ? selectedContradiction.quotes
    : (selectedFinding?.quotes ?? []);
  const segments = buildHighlightedSegments(originalText, activeQuotes);
  const matchCount = segments.filter((s) => s.highlighted).length;
  const hasSelection = Boolean(selectedContradiction || selectedFinding);

  return (
    <section
      aria-labelledby="original-request-heading"
      className="paper-panel overflow-hidden rounded-[16px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="rounded-[6px] border border-[#1F1B16]/10 bg-[#FDFBF7] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
            {sourceType === "audio" ? "Transcript" : "Source"}
          </span>
          <h2
            id="original-request-heading"
            className="text-[15px] font-medium text-[#1F1B16]"
          >
            {sourceType === "audio"
              ? "Verbatim call transcript"
              : "Original client request"}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[12px] text-[#7B7266]">
            {originalText.length} chars
          </span>
          {hasSelection && (
            <button
              type="button"
              onClick={onClearSelection}
              className="btn-secondary inline-flex h-8 items-center gap-1 rounded-[8px] px-2.5 text-[12px] font-medium"
            >
              <X size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      <div
        aria-live="polite"
        className="border-b border-[#1F1B16]/[0.08] bg-[#FDFBF7] px-4 py-2.5 text-[13px] text-[#5E554A]"
      >
        {selectedContradiction ? (
          <span>
            Highlighting{" "}
            <span className="font-medium text-[#1F1B16]">
              {matchCount} conflicting quote{matchCount === 1 ? "" : "s"}
            </span>{" "}
            for Risk Flag ({selectedContradiction.category})
          </span>
        ) : selectedFinding ? (
          selectedFinding.status === "MISSING" ? (
            <span>
              <span className="font-mono font-medium text-[#1F1B16]">
                {selectedFinding.id.toUpperCase()}
              </span>{" "}
              ({selectedFinding.category}) — Missing decision (To be confirmed; no quote in source)
            </span>
          ) : matchCount > 0 ? (
            <span>
              Highlighting{" "}
              <span className="font-medium text-[#1F1B16]">
                {matchCount} match{matchCount === 1 ? "" : "es"}
              </span>{" "}
              for {selectedFinding.id.toUpperCase()} ({selectedFinding.category})
            </span>
          ) : (
            <span>
              {selectedFinding.id.toUpperCase()} ({selectedFinding.category}) — No
              exact quote in source (flagged for manual review)
            </span>
          )
        ) : (
          <span>Select a finding or risk flag to highlight its verbatim quotes</span>
        )}
      </div>

      <div className="max-h-56 overflow-x-hidden overflow-y-auto whitespace-pre-wrap break-words bg-[#FDFBF7] p-4 font-mono text-[13px] leading-[1.65] text-[#1F1B16]">
        {segments.map((segment, index) =>
          segment.highlighted ? (
            <mark
              key={`${selectedContradiction?.id ?? selectedFinding?.id ?? "none"}-${index}`}
              className="quote-highlight-mark font-medium"
            >
              {segment.text}
            </mark>
          ) : (
            <span key={index}>{segment.text}</span>
          )
        )}
      </div>
    </section>
  );
}
