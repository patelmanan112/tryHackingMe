import {
  ArrowRight,
  Ban,
  Check,
  Copy,
  ExternalLink,
  GitCompareArrows,
  HelpCircle,
  Link2,
  MessageSquarePlus,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  encodeClarificationSnapshot,
  removeClarificationSnapshotForProject,
  saveClarificationSnapshotForProject,
  type AnswerReviewDecision,
  type ClientClarificationReply,
  type ClientFeedbackEntry,
  type ScopeDiffEntry,
} from "../utils/clarificationLink.js";
import type { EditableBriefState } from "../utils/formatCopy.js";

interface ScopeDiffPanelProps {
  projectId: string;
  originalMessage?: string;
  brief: EditableBriefState;
  scopeDiffs: ScopeDiffEntry[];
  clientFeedbacks?: ClientFeedbackEntry[];
  canPersistSnapshot?: boolean;
  onImportReply: (
    rawOrReply: string | ClientClarificationReply
  ) => { ok: boolean; error?: string; queuedCount?: number };
  onDecidePendingAnswer?: (
    reviewItemId: string,
    decision: AnswerReviewDecision,
    confirmedWording?: string
  ) => void;
}

const DECISION_LABEL: Record<AnswerReviewDecision, string> = {
  confirm: "Confirmed",
  exclude: "Excluded",
  keep_open: "Kept open",
};

export function ScopeDiffPanel({
  projectId,
  originalMessage,
  brief,
  scopeDiffs,
  clientFeedbacks = [],
  canPersistSnapshot = false,
  onImportReply,
  onDecidePendingAnswer,
}: ScopeDiffPanelProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [replyInput, setReplyInput] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [draftWordings, setDraftWordings] = useState<Record<string, string>>({});

  useEffect(() => {
    if (canPersistSnapshot) {
      saveClarificationSnapshotForProject(projectId, brief, originalMessage);
    } else {
      removeClarificationSnapshotForProject(projectId);
    }
  }, [projectId, brief, originalMessage, canPersistSnapshot]);

  // Completely separate client-only route (/client-answer/<id>) + compact portable share link (?s=...)
  const shortClientFormPath = useMemo(
    () => `/client-answer/${encodeURIComponent(projectId)}`,
    [projectId]
  );

  const portableShareUrl = useMemo(() => {
    const compactToken = encodeClarificationSnapshot(brief);
    const path = `${shortClientFormPath}#s=${encodeURIComponent(compactToken)}`;
    if (typeof window === "undefined") return path;
    return `${window.location.origin}${path}`;
  }, [brief, shortClientFormPath]);

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(portableShareUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      setShowImport(true);
    }
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportSuccess(null);
    if (!replyInput.trim()) {
      setImportError("Type the client's answers or paste a return link first.");
      return;
    }
    const res = onImportReply(replyInput);
    if (!res.ok) {
      setImportError(res.error ?? "Could not read client answers.");
      return;
    }
    setReplyInput("");
    setImportSuccess(
      res.queuedCount === 0
        ? "Those answers were already imported for review."
        : "Client answers queued below for human review — nothing changes until you confirm."
    );
    setShowImport(false);
  };

  const pickSampleAnswerForQuestion = (questionText: string): string => {
    const q = questionText.toLowerCase();
    // Match specific deliverables/integrations ahead of generic timeline/cost qualifiers
    if (/inventory|spare parts|catalog|sku|stock|parts\b/.test(q)) {
      return "Include a searchable spare-parts catalog with CMS categories and stock availability tags.";
    }
    if (/gallery|photo|image|lightbox|video|media volume/.test(q)) {
      return "Include up to 24 portfolio photos across 3 filterable categories with a lightbox view, managed via CMS.";
    }
    if (/booking|calendar|appointment|slot|callback|dispatch|hotline|call/.test(q)) {
      return "Use a simple callback request form for v1 and dial our fixed 24/7 shop hotline for emergencies.";
    }
    if (/stripe|paypal|payment|billing|currency|subscription/.test(q)) {
      return "Charge one-time Stripe Checkout payments in USD with automated email receipts.";
    }
    if (/login|auth|sso|role|permission|user account/.test(q)) {
      return "Users sign in with email magic links; only Admin and Staff roles are needed.";
    }
    if (/page|navigation|section|sitemap/.test(q)) {
      return "Pages needed: Home, Gallery, Services, and Contact.";
    }
    if (/copy|content|logos|branding|images|supply|own/.test(q)) {
      return "Client team will provide final written brand copy, logos, and product photos.";
    }
    if (/target launch|launch date|launch window|deadline|timeline|milestone|asap|soon|month|week/.test(q)) {
      return "Target launch is 2027-01-20 with Phase 1 MVP live first.";
    }
    if (/budget|pricing|fee|cost|range/.test(q)) {
      return "Budget is fixed at $4,500 USD with domain already registered on Cloudflare.";
    }
    return "Confirmed for Phase 1 v1 scope and ready to include in deliverables.";
  };

  const handleSampleClientReply = () => {
    setImportError(null);
    const answers = brief.questions.slice(0, 3).map((q) => ({
      questionId: q.id,
      findingId: q.findingId,
      question: q.question,
      answer: pickSampleAnswerForQuestion(q.question),
    }));

    if (answers.length === 0) {
      setImportError("All open questions have already been answered.");
      return;
    }

    const sampleReply: ClientClarificationReply = {
      v: 1,
      replyId: `demo_${Date.now()}`,
      projectTitle: brief.projectTitle,
      respondedAt: new Date().toISOString(),
      clientName: "Alex Rivera (Client Demo)",
      answers,
      extraNotes: "Approved starting with v1 scope once checklist is locked.",
    };

    const res = onImportReply(sampleReply);
    if (res.ok) {
      setImportSuccess(
        res.queuedCount === 0
          ? "Sample client answers are already awaiting review below."
          : "Sample client answers queued below — review each card before applying to scope."
      );
      setShowImport(false);
    }
  };

  const pendingReviews = useMemo(
    () => (brief.pendingAnswerReviews ?? []).filter((r) => r.status === "pending"),
    [brief.pendingAnswerReviews]
  );
  const latestDiff = scopeDiffs[scopeDiffs.length - 1] ?? null;

  return (
    <section
      aria-labelledby="clarification-diff-heading"
      className="paper-panel overflow-hidden rounded-[16px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
        <div className="flex items-center gap-2">
          <Link2
            size={16}
            strokeWidth={1.6}
            className="text-[#1D4ED8]"
            aria-hidden="true"
          />
          <div>
            <h2
              id="clarification-diff-heading"
              className="text-[15px] font-medium text-[#1F1B16]"
            >
              Client Clarification &amp; v1 → v2 Scope Diff
            </h2>
            <p className="text-[12px] text-[#5E554A]">
              Collect answers via the client form or enter replies — every answer awaits human review before changing scope
            </p>
          </div>
        </div>

        <span
          className={`rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium ${
            canPersistSnapshot
              ? "border-[#166534]/20 bg-[#F0FDF4] text-[#166534]"
              : "border-[#1F1B16]/15 bg-[#EFE9DF] text-[#5E554A]"
          }`}
        >
          {canPersistSnapshot ? "Inbox sync on (human review)" : "Share token only (guest)"}
        </span>
      </div>

      <div className="space-y-3 bg-[#FDFBF7] p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {/* Option 1: Client Form */}
          <div className="rounded-[12px] border border-[#1F1B16]/10 bg-white p-3">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#7B7266]">
              1 · Send Client Question Form
            </p>
            <p className="mt-1 text-[12px] leading-snug text-[#5E554A]">
              {canPersistSnapshot
                ? "Opens a clean Q&A page for your client. Submitted answers queue here for your review."
                : "Opens a tokenized Q&A link (no guest data saved to this browser). Ask your client to copy the return token/link back."}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <a
                href={portableShareUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
              >
                <span>Open Client Form</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                title="Copies a compact shareable URL for email or WhatsApp"
                className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
              >
                {linkCopied ? (
                  <Check size={13} className="text-[#166534]" aria-hidden="true" />
                ) : (
                  <Copy size={13} className="text-[#5E554A]" aria-hidden="true" />
                )}
                <span>{linkCopied ? "Link copied!" : "Copy Share Link"}</span>
              </button>
            </div>
          </div>

          {/* Option 2: Record Answers Manually / Demo */}
          <div className="rounded-[12px] border border-[#1F1B16]/10 bg-white p-3">
            <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#7B7266]">
              2 · Enter Replies or Run Demo
            </p>
            <p className="mt-1 text-[12px] leading-snug text-[#5E554A]">
              {canPersistSnapshot
                ? "Type/paste client replies or queue sample answers below for human review."
                : "As a guest, paste the client's return link or reply token here for review without reloading."}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowImport((v) => !v)}
                className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
              >
                <MessageSquarePlus size={13} className="text-[#1F1B16]" aria-hidden="true" />
                <span>{showImport ? "Close box" : "Enter Answers"}</span>
              </button>
              {brief.questions.length > 0 && (
                <button
                  type="button"
                  onClick={handleSampleClientReply}
                  className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] border-[#1D4ED8]/25 bg-[#EFF6FF]/60 px-3 text-[12px] font-medium text-[#1D4ED8]"
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>Auto-Fill Sample</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {showImport && (
          <form
            onSubmit={handleImportSubmit}
            className="space-y-2.5 rounded-[12px] border border-[#1F1B16]/12 bg-[#F7F4EE]/80 p-3.5"
          >
            <label
              htmlFor="clarification-reply-input"
              className="block text-[12px] font-medium text-[#1F1B16]"
            >
              Type client answers (one per line matching Q1, Q2…), or paste a return link/token
            </label>
            <textarea
              id="clarification-reply-input"
              rows={3}
              value={replyInput}
              onChange={(e) => setReplyInput(e.target.value)}
              placeholder={"Target launch is 2027-01-20\nClient team provides final photos and copy"}
              className="w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 py-2 text-[12px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="btn-secondary h-8 rounded-[8px] px-3 text-[12px] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary h-8 rounded-[8px] px-3.5 text-[12px] font-medium"
              >
                Queue answers for review
              </button>
            </div>
          </form>
        )}

        {importError && (
          <p role="alert" className="text-[12px] font-medium text-[#B91C1C]">
            {importError}
          </p>
        )}
        {importSuccess && (
          <p role="status" className="text-[12px] font-medium text-[#166534]">
            {importSuccess}
          </p>
        )}

        {pendingReviews.length > 0 && (
          <div className="space-y-2.5 rounded-[12px] border border-[#1D4ED8]/25 bg-[#EFF6FF]/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-[#1D4ED8]">
                Pending Review ({pendingReviews.length}) — Human Decision Required
              </p>
              <span className="text-[11px] text-[#5E554A]">
                Suggestions only · nothing applied yet
              </span>
            </div>

            {pendingReviews.map((item) => {
              const suggestionTone =
                item.suggestedKind === "confirmed"
                  ? "border-[#166534]/25 bg-[#F0FDF4] text-[#166534]"
                  : item.suggestedKind === "refusal"
                    ? "border-[#B91C1C]/25 bg-[#FEF2F2] text-[#B91C1C]"
                    : "border-[#B45309]/25 bg-[#FFFBEB] text-[#B45309]";
              const draftValue = draftWordings[item.id] ?? "";

              return (
                <div
                  key={item.id}
                  className="space-y-2 rounded-[10px] border border-[#1F1B16]/12 bg-white p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-medium text-[#1F1B16]">
                        {item.question}
                      </p>
                      <p className="mt-1 rounded-[6px] bg-[#F7F4EE] px-2.5 py-1.5 text-[12px] text-[#1F1B16]">
                        <span className="font-mono text-[11px] text-[#7B7266]">
                          Client wrote:{" "}
                        </span>
                        “{item.clientAnswer}”
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-[#7B7266]">
                        {item.clientName ? `${item.clientName} · ` : ""}
                        {item.respondedAt.slice(0, 16).replace("T", " ")}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-[6px] border px-2 py-0.5 font-mono text-[11px] font-medium ${suggestionTone}`}
                    >
                      Looks like: {item.suggestedKind}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor={`confirm-wording-${item.id}`}
                      className={`block text-[11px] font-medium ${
                        item.suggestedKind === "unsure"
                          ? "text-[#B45309]"
                          : "text-[#5E554A]"
                      }`}
                    >
                      {item.suggestedKind === "unsure"
                        ? 'Enter exact wording to confirm (e.g. "Digital downloads only" for a mixed answer):'
                        : "Wording to confirm (optional — defaults to client quote):"}
                    </label>
                    <input
                      id={`confirm-wording-${item.id}`}
                      type="text"
                      value={draftValue}
                      onChange={(e) =>
                        setDraftWordings((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        item.suggestedKind === "unsure"
                          ? 'Type deliverable wording to confirm, e.g. "Digital downloads only"'
                          : "Optional: refine confirmed wording before clicking Confirm"
                      }
                      className={`w-full rounded-[6px] border px-2.5 py-1.5 text-[12px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none ${
                        item.suggestedKind === "unsure"
                          ? "border-[#B45309]/40 bg-[#FFFBEB]/40"
                          : "border-[#1F1B16]/15 bg-[#FDFBF7]"
                      }`}
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDecidePendingAnswer?.(
                          item.id,
                          "confirm",
                          draftValue.trim() || undefined
                        );
                        setDraftWordings((prev) => {
                          const next = { ...prev };
                          delete next[item.id];
                          return next;
                        });
                      }}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] font-medium transition-colors ${
                        item.suggestedKind === "confirmed"
                          ? "border-[#166534] bg-[#F0FDF4] text-[#166534] ring-1 ring-[#166534]/30"
                          : "border-[#1F1B16]/15 bg-white text-[#1F1B16] hover:bg-[#F7F4EE]"
                      }`}
                    >
                      <Check size={13} aria-hidden="true" />
                      <span>Confirm</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecidePendingAnswer?.(item.id, "exclude")}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] font-medium transition-colors ${
                        item.suggestedKind === "refusal"
                          ? "border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C] ring-1 ring-[#B91C1C]/30"
                          : "border-[#1F1B16]/15 bg-white text-[#1F1B16] hover:bg-[#F7F4EE]"
                      }`}
                    >
                      <Ban size={13} aria-hidden="true" />
                      <span>Exclude</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecidePendingAnswer?.(item.id, "keep_open")}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] font-medium transition-colors ${
                        item.suggestedKind === "unsure"
                          ? "border-[#B45309] bg-[#FFFBEB] text-[#B45309] ring-1 ring-[#B45309]/30"
                          : "border-[#1F1B16]/15 bg-white text-[#1F1B16] hover:bg-[#F7F4EE]"
                      }`}
                    >
                      <HelpCircle size={13} aria-hidden="true" />
                      <span>Keep open</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {latestDiff && (() => {
          const cumulativeBeforePct = scopeDiffs[0]?.beforeClarityPct ?? latestDiff.beforeClarityPct;
          const cumulativeAfterPct = latestDiff.afterClarityPct;
          const cumulativeChecklistAdded = scopeDiffs.reduce(
            (sum, d) => sum + d.addedChecklistTitles.length,
            0
          );
          const cumulativeQuestionsResolved = scopeDiffs.reduce(
            (sum, d) => sum + d.clearedQuestionCount,
            0
          );
          const allResolvedFindings = scopeDiffs.flatMap((d) => d.resolvedFindings);

          return (
          <div className="rounded-[12px] border border-[#166534]/25 bg-[#F0FDF4]/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitCompareArrows
                  size={15}
                  className="text-[#166534]"
                  aria-hidden="true"
                />
                <span className="text-[13px] font-medium text-[#1F1B16]">
                  v1 → v2 Scope Diff
                  {latestDiff.clientName ? ` (${latestDiff.clientName})` : ""}
                </span>
                {latestDiff.decision && (
                  <span className="rounded-[6px] border border-[#1F1B16]/15 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-[#1F1B16]">
                    {DECISION_LABEL[latestDiff.decision]} ·{" "}
                    {latestDiff.appliedAt.slice(0, 16).replace("T", " ")}
                  </span>
                )}
              </div>
              <span className="rounded-[6px] border border-[#166534]/25 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#166534]">
                Clarity: {cumulativeBeforePct}% → {cumulativeAfterPct}%
              </span>
            </div>

            {scopeDiffs.length > 1 && (
              <div className="mt-2 space-y-1 text-[11px] text-[#5E554A]">
                <p className="font-mono text-[10px] uppercase tracking-wide text-[#7B7266]">
                  Earlier decisions in this session:
                </p>
                <ul className="space-y-1">
                  {scopeDiffs
                    .slice(-4, -1)
                    .reverse()
                    .map((entryDiff) => (
                      <li key={entryDiff.id} className="truncate font-mono">
                        • {entryDiff.decision ? DECISION_LABEL[entryDiff.decision] : "Reviewed"} (
                        {entryDiff.appliedAt.slice(0, 16).replace("T", " ")}):{" "}
                        {entryDiff.clientAnswer ?? entryDiff.resolvedFindings[0]?.answer ?? ""}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {allResolvedFindings.length > 0 && (
              <ul className="mt-2.5 space-y-1.5 text-[12px]">
                {allResolvedFindings.map((item, idx) => (
                  <li
                    key={`${item.findingId}_${idx}`}
                    className="flex flex-wrap items-baseline gap-1.5 rounded-[8px] bg-white/90 px-2.5 py-1.5 text-[#1F1B16]"
                  >
                    <span className="font-mono text-[11px] font-medium uppercase text-[#B45309]">
                      {item.previousStatus}
                    </span>
                    <ArrowRight size={11} className="inline text-[#7B7266]" aria-hidden="true" />
                    <span className="font-mono text-[11px] font-medium uppercase text-[#166534]">
                      {item.newStatus}
                    </span>
                    <span className="font-medium">{item.category}:</span>
                    <span className="text-[#5E554A]">“{item.answer}”</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px] text-[#5E554A]">
              <span>
                +{cumulativeChecklistAdded} checklist item(s) added
              </span>
              <span>
                −{cumulativeQuestionsResolved} blocker question(s) resolved
              </span>
            </div>

            {latestDiff.extraNotes && (
              <p className="mt-1.5 text-[12px] text-[#5E554A]">
                Client note: {latestDiff.extraNotes}
              </p>
            )}
          </div>
          );
        })()}

        {clientFeedbacks.length > 0 && (
          <div className="rounded-[12px] border border-[#1D4ED8]/20 bg-[#EFF6FF]/60 p-3.5">
            <p className="font-mono text-[11px] font-medium uppercase text-[#1D4ED8]">
              Client Feedback ({clientFeedbacks[clientFeedbacks.length - 1]!.rating}/5 ·{" "}
              {clientFeedbacks[clientFeedbacks.length - 1]!.label})
            </p>
            {clientFeedbacks[clientFeedbacks.length - 1]!.comment && (
              <p className="mt-1 text-[12px] text-[#1F1B16]">
                “{clientFeedbacks[clientFeedbacks.length - 1]!.comment}”
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
