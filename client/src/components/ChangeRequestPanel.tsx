import {
  AlertTriangle,
  Ban,
  Bookmark,
  Check,
  Copy,
  Lock,
  SearchCheck,
  Server,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import { useState } from "react";
import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import type { AnalysisStrategy } from "../../../shared/schema.js";
import {
  formatChangeRequestCounter,
  type ChangeRequestCandidateItem,
} from "../utils/changeRequestCheck.js";
import type {
  ChangeRequestDecision,
  ChangeRequestVerdict,
  EditableBriefState,
} from "../utils/formatCopy.js";
import {
  buildStrategyOptions,
  getCloudProviderCopy,
} from "../utils/providerStrategyCopy.js";

interface ChangeRequestPanelProps {
  brief: EditableBriefState;
  provider: ProviderPublicInfo;
  strategy: AnalysisStrategy;
  isChecking: boolean;
  pendingCandidates: ChangeRequestCandidateItem[];
  statusMessage: string | null;
  errorMessage?: string | null;
  onLockScope: () => void;
  onUnlockScope: () => void;
  onCheckMessage: (newMessage: string) => Promise<void>;
  onDecideCandidate: (
    item: ChangeRequestCandidateItem,
    decision: ChangeRequestDecision,
    customChecklistTitle?: string
  ) => void;
}

const VERDICT_STYLES: Record<
  ChangeRequestVerdict,
  { badge: string; label: string }
> = {
  IN_SCOPE: {
    badge: "border-[#166534]/25 bg-[#F0FDF4] text-[#166534]",
    label: "IN_SCOPE",
  },
  CONFLICT: {
    badge: "border-[#B91C1C]/25 bg-[#FEF2F2] text-[#B91C1C]",
    label: "CONFLICT",
  },
  NEW_REQUEST: {
    badge: "border-[#1D4ED8]/25 bg-[#EFF6FF] text-[#1D4ED8]",
    label: "NEW_REQUEST",
  },
  NEEDS_REVIEW: {
    badge: "border-[#B45309]/25 bg-[#FFFBEB] text-[#B45309]",
    label: "NEEDS_REVIEW",
  },
};

export function ChangeRequestPanel({
  brief,
  provider,
  strategy,
  isChecking,
  pendingCandidates,
  statusMessage,
  errorMessage,
  onLockScope,
  onUnlockScope,
  onCheckMessage,
  onDecideCandidate,
}: ChangeRequestPanelProps) {
  const [confirmingUnlock, setConfirmingUnlock] = useState(false);
  const [newMessageText, setNewMessageText] = useState("");
  const [draftChecklistTitles, setDraftChecklistTitles] = useState<
    Record<string, string>
  >({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const locked = brief.lockedScope;
  const changeRequests = brief.changeRequests ?? [];
  const counterLabel = formatChangeRequestCounter(changeRequests);

  const cloudCopy = getCloudProviderCopy(provider.id);
  const strategyOptions = buildStrategyOptions(cloudCopy);
  const activeStrategyInfo =
    strategyOptions.find((opt) => opt.id === strategy) ?? strategyOptions[0]!;

  const handleSubmitCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessageText.trim() || isChecking) return;
    await onCheckMessage(newMessageText.trim());
  };

  const handleCopyDraft = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <section
      aria-labelledby="change-request-check-heading"
      className="paper-panel overflow-hidden rounded-[16px]"
    >
      {/* Scope Lock Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
        <div className="flex items-center gap-2">
          {locked ? (
            <Lock
              size={16}
              strokeWidth={1.6}
              className="text-[#166534]"
              aria-hidden="true"
            />
          ) : (
            <Unlock
              size={16}
              strokeWidth={1.6}
              className="text-[#5E554A]"
              aria-hidden="true"
            />
          )}
          <div>
            <h2
              id="change-request-check-heading"
              className="text-[15px] font-medium text-[#1F1B16]"
            >
              {locked ? "Change Request Check" : "Scope Lock & Change Request Check"}
            </h2>
            <p className="text-[12px] text-[#5E554A]">
              {locked
                ? `Scope locked on ${locked.lockedAt.slice(0, 10)} · ${locked.confirmedFindings.length} confirmed finding(s), ${locked.exclusions.length} exclusion(s)`
                : "Lock confirmed deliverables and exclusions before screening new client requests for scope creep."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked ? (
            <button
              type="button"
              onClick={onLockScope}
              className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
            >
              <Lock size={13} aria-hidden="true" />
              <span>Lock scope</span>
            </button>
          ) : confirmingUnlock ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#B45309]">
                Unlock scope?
              </span>
              <button
                type="button"
                onClick={() => {
                  onUnlockScope();
                  setConfirmingUnlock(false);
                }}
                className="inline-flex h-7 items-center rounded-[6px] border border-[#B91C1C]/30 bg-[#FEF2F2] px-2.5 text-[11px] font-medium text-[#B91C1C]"
              >
                Confirm unlock
              </button>
              <button
                type="button"
                onClick={() => setConfirmingUnlock(false)}
                className="btn-secondary inline-flex h-7 items-center rounded-[6px] px-2.5 text-[11px] font-medium"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingUnlock(true)}
              className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
            >
              <Unlock size={13} aria-hidden="true" />
              <span>Unlock scope</span>
            </button>
          )}
        </div>
      </div>

      {locked && (
        <div className="space-y-3.5 bg-[#FDFBF7] p-4">
          {/* Counter Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#1F1B16]/10 bg-white px-3.5 py-2">
            <span className="font-mono text-[12px] font-medium text-[#1F1B16]">
              {counterLabel}
            </span>
            <span className="text-[11px] text-[#7B7266]">
              Suggestions only · nothing changes until you click
            </span>
          </div>

          {/* Check Form */}
          <form onSubmit={handleSubmitCheck} className="space-y-2.5">
            <label
              htmlFor="change-request-input"
              className="block text-[12px] font-medium text-[#1F1B16]"
            >
              Client&apos;s new message to check against locked scope
            </label>
            <textarea
              id="change-request-input"
              rows={3}
              value={newMessageText}
              onChange={(e) => setNewMessageText(e.target.value)}
              placeholder='e.g. "Can you also add a blog?" or "We need Stripe payments added."'
              className="w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 py-2 font-mono text-[12px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#7B7266]">
                Sends ONLY this new message (never old thread history or pending answers)
              </span>
              <button
                type="submit"
                disabled={isChecking || !newMessageText.trim()}
                className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3.5 text-[12px] font-medium disabled:opacity-50"
              >
                <SearchCheck size={14} aria-hidden="true" />
                <span>{isChecking ? "Checking..." : "Check against scope"}</span>
              </button>
            </div>
          </form>

          {/* Same Privacy & Engine Notices as IntakePage */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div
              role="note"
              className="rounded-[10px] border border-[#1F1B16]/10 bg-[#F7F4EE]/80 p-3 text-[11px]"
            >
              <div className="flex items-center gap-1.5 font-medium text-[#1F1B16]">
                <Lock size={12} aria-hidden="true" />
                <span>Remove passwords and secrets</span>
              </div>
              <p className="mt-1 leading-relaxed text-[#5E554A]">
                Strip tokens before checking. Guest briefs stay in memory; signed-in
                and demo projects save locally. {cloudCopy.privacySentence}.
              </p>
            </div>
            <div
              role="note"
              className="rounded-[10px] border border-[#1F1B16]/10 bg-[#F7F4EE]/80 p-3 text-[11px]"
            >
              <div className="flex items-center gap-1.5 font-medium text-[#1F1B16]">
                <Server size={12} aria-hidden="true" />
                <span>Engine: {activeStrategyInfo.label}</span>
              </div>
              <p className="mt-1 leading-relaxed text-[#5E554A]">
                {activeStrategyInfo.description}
              </p>
            </div>
          </div>

          {errorMessage && (
            <p role="alert" className="text-[12px] font-medium text-[#B91C1C]">
              {errorMessage}
            </p>
          )}
          {statusMessage && (
            <p role="status" className="text-[12px] font-medium text-[#5E554A]">
              {statusMessage}
            </p>
          )}

          {/* Pending Detector Cards */}
          {pendingCandidates.length > 0 && (
            <div className="space-y-2.5 rounded-[12px] border border-[#1D4ED8]/25 bg-[#EFF6FF]/40 p-3.5">
              <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#1D4ED8]">
                Detected Scope Checks ({pendingCandidates.length}) — Human Decision Required
              </p>

              {pendingCandidates.map((item) => {
                const style = VERDICT_STYLES[item.verdict];
                const titleValue =
                  draftChecklistTitles[item.id] ?? item.defaultChecklistTitle;

                return (
                  <div
                    key={item.id}
                    className="space-y-2.5 rounded-[10px] border border-[#1F1B16]/12 bg-white p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-[12px] font-medium text-[#1F1B16]">
                          “{item.clientWords}”
                        </p>
                        <p className="text-[11px] text-[#5E554A]">
                          {item.evidenceQuote ? (
                            <>
                              Locked evidence:{" "}
                              <strong className="font-medium text-[#1F1B16]">
                                “{item.evidenceQuote}”
                              </strong>{" "}
                              (locked {item.lockedAt.slice(0, 10)})
                            </>
                          ) : (
                            <>Not present in scope locked on {item.lockedAt.slice(0, 10)}</>
                          )}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium ${style.badge}`}
                      >
                        {style.label}
                      </span>
                    </div>

                    {/* Editable Checklist Title before Accepting */}
                    <div className="space-y-1">
                      <label
                        htmlFor={`cr-title-${item.id}`}
                        className="block text-[11px] font-medium text-[#5E554A]"
                      >
                        Checklist title if accepted into scope:
                      </label>
                      <input
                        id={`cr-title-${item.id}`}
                        type="text"
                        value={titleValue}
                        onChange={(e) =>
                          setDraftChecklistTitles((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-[6px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 py-1.5 text-[12px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>

                    {/* Fixed Draft Reply for NEW_REQUEST / CONFLICT */}
                    {item.draftReply && (
                      <div className="rounded-[8px] border border-[#1F1B16]/10 bg-[#F7F4EE] p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-medium uppercase tracking-wide text-[#7B7266]">
                            Draft reply ({item.verdict === "CONFLICT" ? "conflict clarification" : "out-of-scope quote"})
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyDraft(item.id, item.draftReply!)}
                            className="btn-secondary inline-flex h-6 items-center gap-1 rounded-[6px] px-2 text-[11px] font-medium"
                          >
                            {copiedId === item.id ? (
                              <Check size={11} aria-hidden="true" />
                            ) : (
                              <Copy size={11} aria-hidden="true" />
                            )}
                            <span>{copiedId === item.id ? "Copied" : "Copy"}</span>
                          </button>
                        </div>
                        <p className="mt-1 text-[12px] leading-relaxed text-[#1F1B16]">
                          {item.draftReply}
                        </p>
                      </div>
                    )}

                    {/* Explicit Decision Buttons */}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onDecideCandidate(
                            item,
                            "accepted",
                            titleValue.trim() || item.defaultChecklistTitle
                          );
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#166534]/30 bg-[#F0FDF4] px-3 text-[12px] font-medium text-[#166534] hover:bg-[#DCFCE7]"
                      >
                        <Check size={13} aria-hidden="true" />
                        <span>Accept into scope</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecideCandidate(item, "declined")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 text-[12px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
                      >
                        <Ban size={13} aria-hidden="true" />
                        <span>Decline</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDecideCandidate(item, "parked")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#B45309]/30 bg-[#FFFBEB] px-3 text-[12px] font-medium text-[#B45309] hover:bg-[#FEF3C7]"
                      >
                        <Bookmark size={13} aria-hidden="true" />
                        <span>Park for later</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Change-Request Log */}
          {changeRequests.length > 0 && (
            <div className="space-y-2 rounded-[12px] border border-[#1F1B16]/10 bg-white p-3.5">
              <div className="flex items-center gap-1.5">
                {changeRequests.some((c) => c.verdict === "CONFLICT") ? (
                  <ShieldAlert size={14} className="text-[#B91C1C]" aria-hidden="true" />
                ) : (
                  <AlertTriangle size={14} className="text-[#1D4ED8]" aria-hidden="true" />
                )}
                <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#7B7266]">
                  Change Request Log ({changeRequests.length})
                </p>
              </div>
              <ul className="divide-y divide-[#1F1B16]/[0.07] text-[12px]">
                {changeRequests.map((entry) => (
                  <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-[#1F1B16]">
                        {entry.verdict} → {entry.decision}
                      </span>
                      <span className="font-mono text-[10px] text-[#7B7266]">
                        {entry.detectedAt.slice(0, 16).replace("T", " ")}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#1F1B16]">“{entry.clientWords}”</p>
                    {entry.evidenceQuote && (
                      <p className="text-[11px] text-[#5E554A]">
                        Evidence quote: “{entry.evidenceQuote}”
                      </p>
                    )}
                    {entry.checklistTitle && (
                      <p className="text-[11px] text-[#166534]">
                        Added deliverable: {entry.checklistTitle}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
