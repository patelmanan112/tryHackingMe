import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  GitCompareArrows,
  Link2,
  MessageSquarePlus,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  encodeClarificationSnapshot,
  removeClarificationSnapshotForProject,
  saveClarificationSnapshotForProject,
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
  ) => { ok: boolean; error?: string };
}

export function ScopeDiffPanel({
  projectId,
  originalMessage,
  brief,
  scopeDiffs,
  clientFeedbacks = [],
  canPersistSnapshot = false,
  onImportReply,
}: ScopeDiffPanelProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [replyInput, setReplyInput] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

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
    const path = `${shortClientFormPath}?s=${encodeURIComponent(compactToken)}`;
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
      setImportError(res.error ?? "Could not apply client answers.");
      return;
    }
    setReplyInput("");
    setImportSuccess("Client answers applied — see the v1 → v2 scope diff below.");
    setShowImport(false);
  };

  const pickSampleAnswerForQuestion = (questionText: string): string => {
    const q = questionText.toLowerCase();
    if (/launch|deadline|date|timeline|milestone|asap|soon|month|week/.test(q)) {
      return "Target launch is 2027-01-20 with Phase 1 MVP live first.";
    }
    if (/gallery|photo|image|lightbox|video|media volume/.test(q)) {
      return "Include up to 24 portfolio photos across 3 filterable categories with a lightbox view, managed via CMS.";
    }
    if (/page|navigation|section|sitemap/.test(q)) {
      return "Pages needed: Home, Gallery, Services, and Contact.";
    }
    if (/copy|content|logos|branding|images|supply|own/.test(q)) {
      return "Client team will provide final written brand copy, logos, and product photos.";
    }
    if (/budget|pricing|fee|cost|range/.test(q)) {
      return "Budget is fixed at $4,500 USD with domain already registered on Cloudflare.";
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
      setImportSuccess("Sample client replies applied — view the v1 → v2 scope diff below.");
      setShowImport(false);
    }
  };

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
              Collect answers via the client form or enter replies directly to update scope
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
          {canPersistSnapshot ? "Auto-sync on" : "Share token only (guest)"}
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
                ? "Opens a clean Q&A page for your client. Submitting syncs answers back automatically."
                : "Opens a tokenized Q&A link (no guest data saved to this browser). Ask your client to copy the return token/link back."}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <a
                href={canPersistSnapshot ? shortClientFormPath : portableShareUrl}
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
                ? "Type/paste answers received over email or run sample client answers to preview diff."
                : "As a guest, paste the client's return link or reply token here without reloading this tab."}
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
                Apply answers &amp; compute v1 → v2 diff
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

        {latestDiff && (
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
              </div>
              <span className="rounded-[6px] border border-[#166534]/25 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#166534]">
                Clarity: {latestDiff.beforeClarityPct}% → {latestDiff.afterClarityPct}%
              </span>
            </div>

            {latestDiff.resolvedFindings.length > 0 && (
              <ul className="mt-2.5 space-y-1.5 text-[12px]">
                {latestDiff.resolvedFindings.map((item) => (
                  <li
                    key={item.findingId}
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
                +{latestDiff.addedChecklistTitles.length} checklist item(s) added
              </span>
              <span>
                −{latestDiff.clearedQuestionCount} blocker question(s) resolved
              </span>
            </div>

            {latestDiff.extraNotes && (
              <p className="mt-1.5 text-[12px] text-[#5E554A]">
                Client note: {latestDiff.extraNotes}
              </p>
            )}
          </div>
        )}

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
