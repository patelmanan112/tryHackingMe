import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  GitCompareArrows,
  Link2,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  encodeClarificationSnapshot,
  type ClientClarificationReply,
  type ScopeDiffEntry,
} from "../utils/clarificationLink.js";
import type { EditableBriefState } from "../utils/formatCopy.js";

interface ScopeDiffPanelProps {
  projectId: string;
  brief: EditableBriefState;
  scopeDiffs: ScopeDiffEntry[];
  onImportReply: (
    rawOrReply: string | ClientClarificationReply
  ) => { ok: boolean; error?: string };
}

export function ScopeDiffPanel({
  projectId,
  brief,
  scopeDiffs,
  onImportReply,
}: ScopeDiffPanelProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [replyInput, setReplyInput] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const sharePath = useMemo(() => {
    const token = encodeClarificationSnapshot(brief);
    return `/clarify?d=${encodeURIComponent(token)}&pid=${encodeURIComponent(projectId)}`;
  }, [brief, projectId]);

  const fullShareUrl = useMemo(() => {
    if (typeof window === "undefined") return sharePath;
    return `${window.location.origin}${sharePath}`;
  }, [sharePath]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(fullShareUrl);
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
    const res = onImportReply(replyInput);
    if (!res.ok) {
      setImportError(res.error ?? "Could not import client reply.");
      return;
    }
    setReplyInput("");
    setImportSuccess("Client answers applied and v1 → v2 scope diff recorded.");
    setShowImport(false);
  };

  const handleSampleClientReply = () => {
    setImportError(null);
    const answers = brief.questions.slice(0, 3).map((q, idx) => ({
      questionId: q.id,
      findingId: q.findingId,
      question: q.question,
      answer:
        idx === 0
          ? "Target launch is 2027-01-15 with Phase 1 MVP live first."
          : idx === 1
            ? "Client team will provide final brand copy, logos, and product photos."
            : "Budget is fixed at $4,500 USD with domain already registered on Cloudflare.",
    }));

    if (answers.length === 0) {
      setImportError("No open questions left to simulate a client reply.");
      return;
    }

    const sampleReply: ClientClarificationReply = {
      v: 1,
      projectTitle: brief.projectTitle,
      respondedAt: new Date().toISOString(),
      clientName: "Alex Rivera (Client Demo)",
      answers,
      extraNotes: "Approved starting with v1 scope once checklist is locked.",
    };

    const res = onImportReply(sampleReply);
    if (res.ok) {
      setImportSuccess("Sample client reply imported — view the v1 → v2 scope diff below.");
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
              Client Clarification Link & v1 → v2 Scope Diff
            </h2>
            <p className="text-[12px] text-[#5E554A]">
              Auto-syncs answers when the client submits in Client View · or paste answers manually
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
          >
            {linkCopied ? (
              <Check size={14} className="text-[#166534]" aria-hidden="true" />
            ) : (
              <Copy size={14} className="text-[#5E554A]" aria-hidden="true" />
            )}
            <span>{linkCopied ? "Link copied" : "Copy client link"}</span>
          </button>
          <a
            href={sharePath}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
          >
            <span>Open client view</span>
            <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="space-y-3 bg-[#FDFBF7] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3.5 text-[12px] font-medium"
          >
            <GitCompareArrows size={14} aria-hidden="true" />
            <span>{showImport ? "Hide answer import" : "Import client answers"}</span>
          </button>

          {brief.questions.length > 0 && (
            <button
              type="button"
              onClick={handleSampleClientReply}
              className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
            >
              <Sparkles size={14} className="text-[#1D4ED8]" aria-hidden="true" />
              <span>Simulate client reply</span>
            </button>
          )}
        </div>

        {showImport && (
          <form
            onSubmit={handleImportSubmit}
            className="space-y-2.5 rounded-[12px] border border-[#1F1B16]/12 bg-[#F7F4EE]/70 p-3.5"
          >
            <label
              htmlFor="clarification-reply-input"
              className="block text-[12px] font-medium text-[#1F1B16]"
            >
              Paste client&apos;s return URL, reply token, or plain answers (one per line matching #1, #2…)
            </label>
            <textarea
              id="clarification-reply-input"
              rows={3}
              value={replyInput}
              onChange={(e) => setReplyInput(e.target.value)}
              placeholder={"Target launch is 2027-01-20\nClient team provides final copy and photos"}
              className="w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 py-2 font-mono text-[12px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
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
                Apply answers & compute diff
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
      </div>
    </section>
  );
}
