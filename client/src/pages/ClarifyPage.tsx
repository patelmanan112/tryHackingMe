import {
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  Link2,
  MessageSquareHeart,
  Send,
  Star,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  CLARIFY_CHANNEL_NAME,
  PENDING_FEEDBACK_PREFIX,
  PENDING_REPLY_PREFIX,
  buildClarifyStatusMessages,
  canSyncReplyInCurrentBrowser,
  encodeClarificationReplyBlock,
  encodeClarificationReplyToken,
  resolveClarifySnapshotState,
  type ClarificationSnapshot,
  type ClientClarificationReply,
  type ClientFeedbackEntry,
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

const RATING_OPTIONS: Array<{ rating: number; label: string }> = [
  { rating: 5, label: "Very clear" },
  { rating: 4, label: "Clear" },
  { rating: 3, label: "Okay" },
  { rating: 2, label: "Unclear" },
  { rating: 1, label: "Needs a call" },
];

export function ClarifyPage() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const [searchParams] = useSearchParams();
  const hashParams = useMemo(() => {
    if (typeof window === "undefined") return new URLSearchParams("");
    return new URLSearchParams(window.location.hash.replace(/^#/, ""));
  }, []);
  const token =
    hashParams.get("s") ??
    hashParams.get("d") ??
    searchParams.get("s") ??
    searchParams.get("d") ??
    "";
  const projectId = routeProjectId ?? hashParams.get("pid") ?? searchParams.get("pid") ?? "";

  const hasLocalWorkspace = useMemo(
    () => canSyncReplyInCurrentBrowser(projectId),
    [projectId]
  );

  const linkState = useMemo(
    () => resolveClarifySnapshotState({ projectId, token }),
    [projectId, token]
  );
  const isInvalidLink = linkState.kind === "invalid";
  const isDemoMode = linkState.kind === "sample";
  const snapshot =
    linkState.kind === "loaded" ? linkState.snapshot : SAMPLE_SNAPSHOT;

  const [clientName, setClientName] = useState("");
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [extraNotes, setExtraNotes] = useState("");
  const [generatedReply, setGeneratedReply] = useState<string | null>(null);
  const [returnUrl, setReturnUrl] = useState<string | null>(null);
  const [syncedConnected, setSyncedConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Popup + auto-opened Feedback section state
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState<number>(5);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  const feedbackSectionRef = useRef<HTMLElement | null>(null);

  const handleGenerateReply = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const answeredCount = snapshot.questions.filter(
      (q) => (answersById[q.id] ?? "").trim().length > 0
    ).length;

    if (answeredCount === 0 && extraNotes.trim().length === 0) {
      setSubmitError(
        "Please answer at least one question or add a message before submitting."
      );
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
    setIsSubmitted(true);
    setShowSuccessPopup(true);
    setIsFeedbackOpen(true);

    // Auto-sync ONLY when this browser already holds the saved workspace snapshot for this projectId
    if (hasLocalWorkspace && projectId && typeof window !== "undefined") {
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
    } else {
      setSyncedConnected(false);
    }

    if (projectId && typeof window !== "undefined") {
      setReturnUrl(
        `${window.location.origin}/project/${encodeURIComponent(projectId)}#r=${encodeURIComponent(replyToken)}`
      );
    } else if (typeof window !== "undefined") {
      setReturnUrl(
        `${window.location.origin}/#r=${encodeURIComponent(replyToken)}`
      );
    }
  };

  const closePopupAndFocusFeedback = () => {
    setShowSuccessPopup(false);
    setIsFeedbackOpen(true);
    window.setTimeout(() => {
      feedbackSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  };

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen =
      RATING_OPTIONS.find((r) => r.rating === feedbackRating) ?? RATING_OPTIONS[0]!;
    const entry: ClientFeedbackEntry = {
      id: `fb_${Date.now()}`,
      rating: chosen.rating,
      label: chosen.label,
      comment: feedbackComment.trim(),
      submittedAt: new Date().toISOString(),
    };

    if (syncedConnected && projectId && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          `${PENDING_FEEDBACK_PREFIX}${projectId}`,
          JSON.stringify(entry)
        );
        if (typeof BroadcastChannel !== "undefined") {
          const ch = new BroadcastChannel(CLARIFY_CHANNEL_NAME);
          ch.postMessage({
            type: "clarify_feedback",
            pid: projectId,
            feedback: entry,
          });
          ch.close();
        }
      } catch {
        // Ignore storage errors
      }
    }

    setFeedbackSubmitted(true);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const statusCopy = buildClarifyStatusMessages({
    syncedConnected,
    projectTitle: snapshot.projectTitle,
    rating: feedbackRating,
    hasClientMessage: Boolean(extraNotes.trim()),
  });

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
    <div className="space-y-6">
      {/* Standalone client-only brand bar (no links to internal agency routes) */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1B16]/10 pb-4">
        <div className="flex items-center gap-2.5 text-[#1F1B16]">
          <span className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#1F1B16] text-[#FDFBF7]">
            <FileCheck2 size={16} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <div>
            <span className="text-[16px] font-medium leading-none">
              BriefReady
            </span>
            <p className="mt-0.5 text-[11px] text-[#7B7266]">
              Client Scope Confirmation Link
            </p>
          </div>
        </div>
        <span className="rounded-full border border-[#1D4ED8]/20 bg-[#EFF6FF] px-3 py-1 font-mono text-[11px] font-medium text-[#1D4ED8]">
          {isInvalidLink
            ? "Invalid Clarification Link"
            : isDemoMode
              ? "Client Answer Preview"
              : "Client Answer Access Only"}
        </span>
      </header>

      {isInvalidLink ? (
        <section
          role="alert"
          className="paper-panel mx-auto max-w-lg rounded-[16px] border-[#B91C1C]/25 bg-[#FDFBF7] p-8 text-center"
        >
          <h1 className="font-serif text-[26px] leading-tight text-[#1F1B16]">
            This link is invalid or incomplete
          </h1>
          <p className="mt-2.5 text-[14px] leading-relaxed text-[#5E554A]">
            The project questions could not be loaded from this URL. Please ask
            your project lead to copy and share the full clarification link again.
          </p>
        </section>
      ) : (
        <>

      {/* Modal Popup on Submit: "Answers connected to BriefReady!" */}
      {showSuccessPopup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="popup-answers-connected-title"
          onKeyDown={(e) => {
            if (e.key === "Escape") closePopupAndFocusFeedback();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1B16]/45 p-4 backdrop-blur-[2px]"
        >
          <div className="paper-panel relative w-full max-w-md rounded-[18px] border-[#166534]/30 bg-[#FDFBF7] p-6 shadow-xl">
            <button
              type="button"
              onClick={closePopupAndFocusFeedback}
              aria-label="Close popup"
              className="absolute right-4 top-4 rounded-[8px] p-1 text-[#7B7266] hover:bg-[#EFE9DF] hover:text-[#1F1B16]"
            >
              <X size={16} aria-hidden="true" />
            </button>

            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#166534]/25 bg-[#F0FDF4] text-[#166534]">
              <CheckCircle2 size={22} aria-hidden="true" />
            </div>

            <h2
              id="popup-answers-connected-title"
              className="mt-4 font-serif text-[24px] leading-tight text-[#1F1B16]"
            >
              {statusCopy.popupTitle}
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[#5E554A]">
              {statusCopy.popupBody}
            </p>
            {!syncedConnected && (
              <p className="mt-2 rounded-[8px] border border-[#1F1B16]/10 bg-[#F7F4EE] px-3 py-2 text-[12px] leading-relaxed text-[#5E554A]">
                If your project lead uses BriefReady as a guest, pasting the reply
                token into <strong>Enter Answers</strong> on their open tab avoids
                reloading and losing session state.
              </p>
            )}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {!syncedConnected && returnUrl && (
                <button
                  type="button"
                  onClick={() => void handleCopy(returnUrl)}
                  className="btn-secondary inline-flex h-10 items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-medium"
                >
                  <Link2 size={14} aria-hidden="true" />
                  <span>{copied ? "Copied!" : "Copy return link"}</span>
                </button>
              )}
              {!syncedConnected && generatedReply && (
                <button
                  type="button"
                  onClick={() => void handleCopy(generatedReply)}
                  className="btn-secondary inline-flex h-10 items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-medium"
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>{copied ? "Copied!" : "Copy reply token"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={closePopupAndFocusFeedback}
                className="btn-primary inline-flex h-10 items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-medium"
              >
                <span>Share Quick Feedback</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {feedbackSubmitted ? (
        <section
          role="status"
          aria-live="polite"
          className="paper-panel space-y-5 rounded-[18px] border-[#166534]/30 bg-[#FDFBF7] p-8 text-center"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#166534]/25 bg-[#F0FDF4] text-[#166534]">
            <CheckCircle2 size={28} aria-hidden="true" />
          </div>
          <div>
            <p
              className={`font-mono text-[11px] font-medium uppercase tracking-wider ${
                syncedConnected ? "text-[#166534]" : "text-[#B45309]"
              }`}
            >
              {statusCopy.thankYouEyebrow}
            </p>
            <h1 className="mt-2 font-serif text-[32px] leading-tight text-[#1F1B16]">
              {statusCopy.thankYouHeadline}
            </h1>
            <p className="mx-auto mt-2.5 max-w-lg text-[14px] leading-relaxed text-[#5E554A]">
              {statusCopy.thankYouBody}
            </p>
          </div>

          <div className="mx-auto max-w-md rounded-[12px] border border-[#1F1B16]/10 bg-[#F7F4EE] px-4 py-3 text-left text-[13px]">
            <p className="font-medium text-[#1F1B16]">Response summary</p>
            <ul className="mt-1.5 space-y-1 text-[12px] text-[#5E554A]">
              <li>
                • Scope answers:{" "}
                {
                  snapshot.questions.filter(
                    (q) => (answersById[q.id] ?? "").trim().length > 0
                  ).length
                }
              </li>
              {extraNotes.trim() && <li>• Client message attached</li>}
              <li>• Feedback rating: {feedbackRating}/5</li>
              <li>
                • Delivery status:{" "}
                {syncedConnected
                  ? "Synced to BriefReady in this browser"
                  : "Not sent yet — copy and share the return link below"}
              </li>
            </ul>
          </div>

          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {returnUrl && (
              <button
                type="button"
                onClick={() => void handleCopy(returnUrl)}
                className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-4 text-[12px] font-medium"
              >
                <Link2 size={13} aria-hidden="true" />
                <span>{copied ? "Copied!" : "Copy return link"}</span>
              </button>
            )}
            {generatedReply && (
              <button
                type="button"
                onClick={() => void handleCopy(generatedReply)}
                className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-4 text-[12px] font-medium"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? "Copied!" : "Copy reply token"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedbackSubmitted(false)}
              className="btn-secondary inline-flex h-9 items-center rounded-[8px] px-4 text-[12px] font-medium"
            >
              Update responses
            </button>
          </div>

          {generatedReply && (
            <details className="mx-auto max-w-md rounded-[10px] border border-[#1F1B16]/12 bg-[#F7F4EE] px-3.5 py-2.5 text-left text-[12px]">
              <summary className="cursor-pointer font-medium text-[#5E554A] select-none">
                Manual reply token
              </summary>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(generatedReply)}
                  className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copied ? "Copied!" : "Copy backup token"}</span>
                </button>
              </div>
            </details>
          )}
        </section>
      ) : (
        <>
          {/* Brief Context */}
          <div className="paper-panel rounded-[16px] p-6">
        <h1 className="font-serif text-[28px] leading-tight text-[#1F1B16]">
          {snapshot.projectTitle}
        </h1>
        {snapshot.summary && (
          <p className="mt-2 text-[14px] leading-relaxed text-[#5E554A]">
            {snapshot.summary}
          </p>
        )}

        {snapshot.originalMessage && (
          <details className="mt-4 rounded-[12px] border border-[#1F1B16]/12 bg-[#F7F4EE] px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-medium text-[#1F1B16] select-none">
              Original client message sent
            </summary>
            <p className="mt-2 whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-[#5E554A]">
              {snapshot.originalMessage}
            </p>
          </details>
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

      {/* Answer Form */}
      <form
        onSubmit={handleGenerateReply}
        className="paper-panel space-y-5 rounded-[16px] p-6"
      >
        <div>
          <h2 className="text-[17px] font-medium text-[#1F1B16]">
            Questions to confirm before kickoff
          </h2>
          <p className="mt-1 text-[13px] text-[#5E554A]">
            Fill in your answers below and submit them for your project lead to review before confirming scope.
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
              All tracked questions have already been answered. Add any final message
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
                  className="mt-2.5 w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 py-2 text-[13px] text-[#1F1B16] focus:border-[#1D4ED8]"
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
            Client message / additional details (optional)
          </label>
          <textarea
            id="client-extra-notes"
            rows={2}
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
            placeholder="Write a message to attach with your answers (timeline updates, budget cap, assets ready)..."
            className="mt-1.5 w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 py-2 text-[13px] text-[#1F1B16] focus:border-[#1D4ED8]"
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
            {isSubmitted ? (
              <CheckCircle2 size={15} aria-hidden="true" />
            ) : (
              <Send size={15} aria-hidden="true" />
            )}
            <span>{isSubmitted ? "Answers submitted ✓" : "Submit answers"}</span>
          </button>

          {isSubmitted && (
            <span
              className={`text-[13px] font-medium ${
                syncedConnected ? "text-[#166534]" : "text-[#B45309]"
              }`}
            >
              {statusCopy.inlineStatus}
            </span>
          )}
        </div>
        {isSubmitted && !syncedConnected && returnUrl && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#B45309]/25 bg-[#FFFBEB] px-3.5 py-2.5 text-[12px] text-[#92400E]">
            <span>
              Answers are saved locally on this device — send this return link back to your project lead:
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(returnUrl)}
              className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-white px-3 text-[12px] font-medium text-[#1F1B16]"
            >
              <Link2 size={13} aria-hidden="true" />
              <span>{copied ? "Copied!" : "Copy return link"}</span>
            </button>
          </div>
        )}
      </form>

      {/* Auto-Opened Client Feedback Section after submission */}
      {isFeedbackOpen && (
        <section
          ref={feedbackSectionRef}
          aria-labelledby="client-feedback-heading"
          className="paper-panel space-y-4 rounded-[16px] border-[#1D4ED8]/25 bg-[#FDFBF7] p-6"
        >
          <div className="flex items-center gap-2">
            <MessageSquareHeart
              size={18}
              className="text-[#1D4ED8]"
              aria-hidden="true"
            />
            <div>
              <h2
                id="client-feedback-heading"
                className="text-[17px] font-medium text-[#1F1B16]"
              >
                Client Feedback
              </h2>
              <p className="text-[13px] text-[#5E554A]">
                How clear were these scope questions and brief summary?
              </p>
            </div>
          </div>

          {feedbackSubmitted ? (
            <div
              role="status"
              className={`flex items-center gap-2.5 rounded-[12px] border p-4 text-[13px] font-medium ${
                syncedConnected
                  ? "border-[#166534]/25 bg-[#F0FDF4] text-[#166534]"
                  : "border-[#B45309]/25 bg-[#FFFBEB] text-[#92400E]"
              }`}
            >
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>{statusCopy.feedbackNotice}</span>
            </div>
          ) : (
            <form onSubmit={handleFeedbackSubmit} className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {RATING_OPTIONS.map((opt) => {
                  const selected = feedbackRating === opt.rating;
                  return (
                    <button
                      key={opt.rating}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setFeedbackRating(opt.rating)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] font-medium transition-colors ${
                        selected
                          ? "border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]"
                          : "border-[#1F1B16]/12 bg-white text-[#5E554A] hover:bg-[#F7F4EE]"
                      }`}
                    >
                      <Star
                        size={13}
                        className={selected ? "fill-[#1D4ED8] text-[#1D4ED8]" : ""}
                        aria-hidden="true"
                      />
                      <span>
                        {opt.rating}/5 · {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label
                  htmlFor="client-feedback-comment"
                  className="block text-[13px] font-medium text-[#1F1B16]"
                >
                  Additional feedback (optional)
                </label>
                <textarea
                  id="client-feedback-comment"
                  rows={2}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Was anything missing or confusing? Share quick feedback for your project lead..."
                  className="mt-1.5 w-full rounded-[8px] border border-[#1F1B16]/15 bg-white px-3 py-2 text-[13px] text-[#1F1B16] focus:border-[#1D4ED8]"
                />
              </div>

              <button
                type="submit"
                className="btn-primary inline-flex h-10 items-center gap-2 rounded-[8px] px-4 text-[13px] font-medium"
              >
                <Send size={14} aria-hidden="true" />
                <span>Submit Feedback</span>
              </button>
            </form>
          )}

          {generatedReply && (
            <div className="space-y-2 rounded-[10px] border border-[#1F1B16]/12 bg-[#F7F4EE] px-3.5 py-3 text-[12px]">
              <p className="font-medium text-[#1F1B16]">
                {syncedConnected
                  ? "Optional cross-device return link"
                  : "Copy and send this return link to your project lead (required — not sent automatically)"}
              </p>
              <div className="flex flex-wrap gap-2">
                {returnUrl && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(returnUrl)}
                    className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
                  >
                    <Link2 size={13} aria-hidden="true" />
                    <span>{copied ? "Copied!" : "Copy return link"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopy(generatedReply)}
                  className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
                >
                  {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                  <span>{copied ? "Copied!" : "Copy backup token"}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
        </>
      )}
        </>
      )}
    </div>
  );
}
