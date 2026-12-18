import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import type { Finding } from "../../../shared/schema.js";

interface ScopeClarityMeterProps {
  findings: Finding[];
  provider: ProviderPublicInfo;
  questionCount: number;
  pendingReviewCount?: number;
}

export function ScopeClarityMeter({
  findings,
  provider,
  questionCount,
  pendingReviewCount = 0,
}: ScopeClarityMeterProps) {
  const confirmed = findings.filter((f) => f.status === "CONFIRMED").length;
  const unclear = findings.filter((f) => f.status === "UNCLEAR").length;
  const missing = findings.filter((f) => f.status === "MISSING").length;
  const total = Math.max(1, findings.length);

  const confirmedPct = Math.round((confirmed / total) * 100);
  const unclearPct = Math.round((unclear / total) * 100);
  const missingPct = Math.max(0, 100 - confirmedPct - unclearPct);

  const needsClarification = missing > 0 || unclear > 0;
  const isExternal = provider.isExternal;
  const isLocal = provider.id === "mock";

  const sourceLabel = isLocal
    ? "Response by local server (not external AI)"
    : `This response is ${provider.name}-based`;

  const sourceBadgeClass = isExternal
    ? "border-[#1D4ED8]/25 bg-[#EFF6FF] text-[#1D4ED8]"
    : "border-[#1F1B16]/15 bg-[#EFE9DF] text-[#1F1B16]";

  return (
    <section
      aria-label="Draft review notice and scope clarity"
      className="paper-panel overflow-hidden rounded-[16px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-[6px] border border-[#B45309]/25 bg-[#FFFBEB] px-2.5 py-1 font-mono text-[12px] font-medium text-[#B45309]">
            Draft · manual review required
          </span>
          <span
            className={`rounded-[6px] border px-2.5 py-1 font-mono text-[12px] font-medium ${
              needsClarification
                ? "border-[#B91C1C]/20 bg-[#FEF2F2] text-[#B91C1C]"
                : "border-[#166534]/20 bg-[#F0FDF4] text-[#166534]"
            }`}
          >
            {needsClarification
              ? `Hold quote · ${questionCount} open question${questionCount === 1 ? "" : "s"}`
              : "Ready for sign-off"}
          </span>
          <span
            className={`rounded-[6px] border px-2.5 py-1 font-mono text-[12px] font-medium ${sourceBadgeClass}`}
          >
            {sourceLabel}
          </span>
          {pendingReviewCount > 0 && (
            <span className="rounded-[6px] border border-[#1D4ED8]/25 bg-[#EFF6FF] px-2.5 py-1 font-mono text-[12px] font-medium text-[#1D4ED8]">
              {pendingReviewCount} answer{pendingReviewCount === 1 ? "" : "s"} awaiting review
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-[12px]">
          <span className="font-medium text-[#166534]">{confirmed} Confirmed</span>
          <span className="text-[#7B7266]">·</span>
          <span className="font-medium text-[#B45309]">{unclear} Unclear</span>
          <span className="text-[#7B7266]">·</span>
          <span className="font-medium text-[#B91C1C]">{missing} Missing</span>
          <span className="hidden text-[#1F1B16]/20 sm:inline">|</span>
          <span className="hidden text-[#7B7266] sm:inline">{provider.name}</span>
        </div>
      </div>

      <div
        role="img"
        aria-label={`${confirmed} confirmed, ${unclear} unclear, ${missing} missing`}
        className="flex h-1.5 w-full bg-[#EFE9DF]"
      >
        {confirmed > 0 && (
          <div
            style={{ width: `${confirmedPct}%` }}
            className="bg-[#166534] transition-[width] duration-300"
          />
        )}
        {unclear > 0 && (
          <div
            style={{ width: `${unclearPct}%` }}
            className="bg-[#B45309] transition-[width] duration-300"
          />
        )}
        {missing > 0 && (
          <div
            style={{ width: `${missingPct}%` }}
            className="bg-[#B91C1C] transition-[width] duration-300"
          />
        )}
      </div>
    </section>
  );
}
