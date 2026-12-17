import { ArrowRight, Check, CheckCircle2, Copy, FileCheck2, Link2, Send } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  CLARIFY_CHANNEL_NAME,
  PENDING_REPLY_PREFIX,
} from "../context/BriefSessionContext.js";
import {
  decodeClarificationSnapshot,
  encodeClarificationReplyBlock,
  encodeClarificationReplyToken,
  loadClarificationSnapshotForProject,
  type ClarificationSnapshot,
  type ClientClarificationReply,
} from "../utils/clarificationLink.js";

const SAMPLE_SNAPSHOT: ClarificationSnapshot = {
  v: 1,
  projectTitle: "Website with Gallery & Booking Form",
  summary:
    "Client requested a website with a gallery ASAP. Key scope decisions need written confirmation before final quoting.",
  confirmedPoints: [
    {
      id: "f1",
      category: "Core Deliverable",
      text: '"website" — Core web presence confirmed.',
    },
    {
      id: "f2",
      category: "Feature",
      text: '"gallery" — Media gallery section requested.',
    },
  ],
  questions: [
    {
      id: "q1",
      rank: 1,
      blockerLevel: "critical",
      question: "What concrete target launch date should replace 'ASAP'?",
      rationale: "Schedule bounds engineering phasing and sprint capacity.",
      findingId: "f3",
    },
    {
      id: "q2",
      rank: 2,
      blockerLevel: "high",
      question: "Which exact pages and gallery upload workflow are needed for v1?",
      rationale: "Determines CMS vs. static asset pipeline.",
      findingId: "f4",
    },
  ],
};

export function ClarifyPage() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("s") ?? searchParams.get("d") ?? "";
  const projectId = routeProjectId ?? searchParams.get("pid") ?? "";

  const decoded = useMemo(() => {
    const fromStorage = projectId
      ? loadClarificationSnapshotForProject(projectId)
      : null;
    if (fromStorage) return fromStorage;
    return decodeClarificationSnapshot(token);
  }, [projectId, token]);
  const snapshot = decoded ?? SAMPLE_SNAPSHOT;
  const isDemoMode = !decoded;

  const [clientName, setClientName] = useState("");
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [extraNotes, setExtraNotes] = useState("");
  const [generatedReply, setGeneratedReply] = useState<string | null>(null);
  const [returnPath, setReturnPath] = useState<string | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);
  const [syncedConnected, setSyncedConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showSubmitNotification, setShowSubmitNotification] = useState(false);
  const confirmationRef = useRef<HTMLElement | null>(null);

  const handleGenerateReply = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const hasAnyAnswer =
      snapshot.questions.some((q) => (answersById[q.id] ?? "").trim().length > 0) ||
      extraNotes.trim().length > 0;
    if (!hasAnyAnswer) {
      setSubmitError("Please answer at least one question or add a note before submitting.");
      return;
    }

    const replyId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const reply: ClientClarificationReply = {
      v: 1,
      replyId,
      projectTitle: snapshot.projectTitle,
      respondedAt: new Date().toISOString(),
      clientName: clientName.trim() || undefined,
      answers: snapshot.questions.map((q) => ({
        questionId: q.id,
        findingId: q.findingId,
        question: q.question,
        answer: (answersById[q.id] ?? "").trim(),
      })),
      extraNotes: extraNotes.trim() || undefined,
    };

    const block = encodeClarificationReplyBlock(reply);
    const replyToken = encodeClarificationReplyToken(reply);
    setGeneratedReply(block);
    setShowSubmitNotification(true);
    window.setTimeout(() => {
      confirmationRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);

    // Auto-connect answers directly back to the BriefReady workspace tab
    if (projectId && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `${PENDING_REPLY_PREFIX}${projectId}`,
          JSON.stringify(reply)
        );
        if (typeof BroadcastChannel !== "undefined") {
          const ch = new BroadcastChannel(CLARIFY_CHANNEL_NAME);
          ch.postMessage({ type: "clarify_reply", pid: projectId, reply });
          ch.close();
        }
        setSyncedConnected(true);
      } catch {
        setSyncedConnected(false);
      }

      const nextPath = `/project/${encodeURIComponent(projectId)}`;
      setReturnPath(nextPath);
      setReturnUrl(
        `${window.location.origin}${nextPath}?r=${encodeURIComponent(replyToken)}`
      );
    } else if (typeof window !== "undefined") {
      const fallbackUrl = `${window.location.origin}/?r=${encodeURIComponent(replyToken)}`;
      setReturnPath(null);
      setReturnUrl(fallbackUrl);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {showSubmitNotification && (
        <div
          role="status"
          aria-live="polite"
          className="sticky top-20 z-30 flex items-start justify-between gap-3 rounded-[12px] border border-[#166534]/30 bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#166534] shadow-sm"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[#166534]" aria-hidden="true" />
            <div>
              <p className="font-medium text-[#1F1B16]">
                Your answers have been submitted!
              </p>
              <p className="mt-0.5 text-[12px] text-[#166534]">
                {syncedConnected
                  ? "Connected directly to the BriefReady brief. You can close this tab or click below to view the updated scope."
                  : "Your structured response is ready below to send to your project lead."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSubmitNotification(false)}
            className="text-[12px] font-medium text-[#166534] underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="paper-panel rounded-[16px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#1D4ED8]/20 bg-[#EFF6FF] px-3 py-1 font-mono text-[11px] font-medium text-[#1D4ED8]">
            <FileCheck2 size={13} aria-hidden="true" />
            <span>
              {isDemoMode
                ? "Client Clarification Preview (Demo)"
                : "Client Clarification Portal · Read-Only Brief"}
            </span>
          </div>
          <Link
            to="/"
            className="text-[12px] font-medium text-[#5E554A] underline-offset-4 hover:text-[#1F1B16] hover:underline"
          >
            Back to BriefReady studio
          </Link>
        </div>

        <h1 className="mt-4 font-serif text-[28px] leading-tight text-[#1F1B16]">
          {snapshot.projectTitle}
        </h1>
        {snapshot.summary && (
          <p className="mt-2 text-[14px] leading-relaxed text-[#5E554A]">
            {snapshot.summary}
          </p>
        )}

        {snapshot.confirmedPoints.length > 0 && (
          <div className="mt-5 rounded-[12px] border border-[#166534]/20 bg-[#F0FDF4]/60 p-4">
            <h2 className="text-[13px] font-medium text-[#166534]">
              Confirmed scope points so far
            </h2>
            <ul className="mt-2 space-y-1.5 text-[13px] text-[#1F1B16]">
              {snapshot.confirmedPoints.map((pt) => (
                <li key={pt.id} className="flex items-start gap-2">
                  <Check
                    size={15}
                    className="mt-0.5 shrink-0 text-[#166534]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="font-medium">{pt.category}:</strong> {pt.text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <form
        onSubmit={handleGenerateReply}
        className="paper-panel space-y-5 rounded-[16px] p-6"
      >
        <div>
          <h2 className="text-[17px] font-medium text-[#1F1B16]">
            Questions to confirm before kickoff
          </h2>
          <p className="mt-1 text-[13px] text-[#5E554A]">
            Fill in your answers below and send the generated response back to your
            project lead.
          </p>
        </div>

        <div>
          <label
            htmlFor="client-name-input"
            className="block text-[13px] font-medium text-[#1F1B16]"
          >
            Your name or role (optional)
          </label>
          <input
            id="client-name-input"
            type="text"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="e.g. Sarah Jenkins, Founder"
            className="mt-1.5 h-10 w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 text-[13px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <div className="space-y-4">
          {snapshot.questions.length === 0 ? (
            <p className="rounded-[12px] border border-[#1F1B16]/10 bg-[#F7F4EE] p-4 text-[13px] text-[#5E554A]">
              All tracked questions have already been answered. Add any final notes
              below.
            </p>
          ) : (
            snapshot.questions.map((q) => (
              <div
                key={q.id}
                className="rounded-[12px] border border-[#1F1B16]/10 bg-[#FDFBF7] p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-medium text-[#7B7266]">
                    #{q.rank}
                  </span>
                  <span className="rounded-[6px] border border-[#B45309]/25 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[11px] font-medium uppercase text-[#B45309]">
                    {q.blockerLevel}
                  </span>
                </div>
                <label
                  htmlFor={`answer-${q.id}`}
                  className="mt-2 block text-[14px] font-medium text-[#1F1B16]"
                >
                  {q.question}
                </label>
                <p className="mt-1 text-[12px] text-[#5E554A]">
                  Why it matters: {q.rationale}
                </p>
                <textarea
                  id={`answer-${q.id}`}
                  rows={2}
                  value={answersById[q.id] ?? ""}
                  onChange={(e) =>
                    setAnswersById((prev) => ({
                      ...prev,
                      [q.id]: e.target.value,
                    }))
                  }
                  placeholder="Type your decision or answer here..."
                  className="mt-2.5 w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 py-2 text-[13px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
            ))
          )}
        </div>

        <div>
          <label
            htmlFor="client-extra-notes"
            className="block text-[13px] font-medium text-[#1F1B16]"
          >
            Additional constraints or notes (optional)
          </label>
          <textarea
            id="client-extra-notes"
            rows={2}
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
            placeholder="Any timeline updates, budget caps, or assets ready to share..."
            className="mt-1.5 w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 py-2 text-[13px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        {submitError && (
          <div
            role="alert"
            className="rounded-[10px] border border-[#B91C1C]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#B91C1C]"
          >
            {submitError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-5 text-[14px] font-medium sm:w-auto"
          >
            {showSubmitNotification ? (
              <CheckCircle2 size={15} aria-hidden="true" />
            ) : (
              <Send size={15} aria-hidden="true" />
            )}
            <span>
              {showSubmitNotification
                ? "Submitted ✓"
                : projectId
                  ? "Submit & connect answers"
                  : "Submit answers"}
            </span>
          </button>

          {showSubmitNotification && (
            <span className="text-[13px] font-medium text-[#166534]">
              Your answers have been submitted.
            </span>
          )}
        </div>
      </form>

      {generatedReply && (
        <section
          ref={confirmationRef}
          className="paper-panel space-y-3 rounded-[16px] border-[#166534]/25 bg-[#F0FDF4]/60 p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16px] font-medium text-[#1F1B16]">
              {syncedConnected
                ? "Answers connected to BriefReady!"
                : "Clarification response ready"}
            </h2>
            {syncedConnected && (
              <span className="rounded-[6px] border border-[#166534]/25 bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#166534]">
                Synced automatically
              </span>
            )}
          </div>
          <p className="text-[13px] text-[#5E554A]">
            {syncedConnected
              ? "Your answers have already been sent to the open BriefReady workspace tab. You can switch back directly or click below to view the v1 → v2 Scope Diff."
              : "Send the return link below back to your project lead so they can apply your answers with one click."}
          </p>

          <div className="flex flex-wrap gap-2">
            {returnPath && (
              <Link
                to={returnPath}
                className="btn-primary inline-flex h-10 items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-medium"
              >
                <span>Open updated brief &amp; v1 → v2 diff</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
            {returnUrl && (
              <button
                type="button"
                onClick={() => void handleCopy(returnUrl)}
                className="btn-secondary inline-flex h-10 items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-medium"
              >
                <Link2 size={14} />
                <span>{copied ? "Copied!" : "Copy 1-click return link"}</span>
              </button>
            )}
          </div>

          <details className="rounded-[10px] border border-[#1F1B16]/12 bg-white/80 px-3.5 py-2.5 text-[12px]">
            <summary className="cursor-pointer font-medium text-[#5E554A] select-none">
              Manual backup token (for cross-device paste)
            </summary>
            <textarea
              readOnly
              rows={2}
              value={generatedReply}
              className="mt-2 w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 py-2 font-mono text-[11px] text-[#1F1B16]"
            />
            <button
              type="button"
              onClick={() => void handleCopy(generatedReply)}
              className="btn-secondary mt-2 inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? "Copied" : "Copy backup token"}</span>
            </button>
          </details>
        </section>
      )}
    </div>
  );
}
