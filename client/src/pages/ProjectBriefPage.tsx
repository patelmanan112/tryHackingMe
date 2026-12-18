import { ArrowRight, Check, Copy, FileSearch } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type {
  BlockerLevel,
  ManualVerificationItem,
  RankedQuestion,
  UpcomingQuestion,
} from "../../../shared/schema.js";
import { BriefEditor } from "../components/BriefEditor.js";
import { ChangeRequestPanel } from "../components/ChangeRequestPanel.js";
import { ContradictionsPanel } from "../components/ContradictionsPanel.js";
import { HighlightableRequest } from "../components/HighlightableRequest.js";
import { ProjectThreadPanel } from "../components/ProjectThreadPanel.js";
import { ScopeClarityMeter } from "../components/ScopeClarityMeter.js";
import { ScopeDiffPanel } from "../components/ScopeDiffPanel.js";
import { useBriefSession } from "../context/BriefSessionContext.js";
import {
  encodeClarificationReplyBlock,
  parseClarificationReplyInput,
} from "../utils/clarificationLink.js";
import {
  formatChangeRequestCounter,
  type ChangeRequestCandidateItem,
} from "../utils/changeRequestCheck.js";

export function ProjectBriefPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    history,
    currentUser,
    provider,
    strategy,
    isLoading,
    errorMessage,
    setActiveProjectId,
    updateProjectBrief,
    importClarificationReply,
    decidePendingClarificationAnswer,
    lockScope,
    unlockScope,
    checkChangeRequest,
    decideChangeRequestItem,
    addFollowUpMessage,
  } = useBriefSession();
  const [copiedReplyToken, setCopiedReplyToken] = useState(false);
  const [isCheckingChangeRequest, setIsCheckingChangeRequest] = useState(false);
  const [changeRequestError, setChangeRequestError] = useState<string | null>(null);
  const [changeRequestStatus, setChangeRequestStatus] = useState<string | null>(null);
  const [pendingChangeCandidatesByProject, setPendingChangeCandidatesByProject] =
    useState<Record<string, ChangeRequestCandidateItem[]>>({});

  const entry = useMemo(
    () => history.find((item) => item.id === projectId) ?? null,
    [history, projectId]
  );

  const [selectedContradictionId, setSelectedContradictionId] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (entry) {
      setActiveProjectId(entry.id);
      setSelectedContradictionId(null);
    }
  }, [entry, setActiveProjectId]);

  const hashReplyParam = useMemo(() => {
    if (typeof window === "undefined") return null;
    const hp = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    return hp.get("r") ?? hp.get("reply");
  }, []);
  const replyParam =
    hashReplyParam ?? searchParams.get("r") ?? searchParams.get("reply");
  const decodedReturnReply = useMemo(() => {
    if (!replyParam) return null;
    return (
      parseClarificationReplyInput(`#r=${encodeURIComponent(replyParam)}`) ??
      parseClarificationReplyInput(replyParam)
    );
  }, [replyParam]);

  useEffect(() => {
    if (!entry || !replyParam || typeof window === "undefined") return;
    importClarificationReply(entry.id, window.location.href);
    const next = new URLSearchParams(searchParams);
    next.delete("r");
    next.delete("reply");
    setSearchParams(next, { replace: true });
    if (window.location.hash) {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${next.toString() ? `?${next.toString()}` : ""}`
      );
    }
  }, [entry, replyParam, importClarificationReply, searchParams, setSearchParams]);

  const copyReplyForOpenTab = async () => {
    const tokenText = decodedReturnReply
      ? encodeClarificationReplyBlock(decodedReturnReply)
      : typeof window !== "undefined"
        ? window.location.href
        : (replyParam ?? "");
    try {
      await navigator.clipboard.writeText(tokenText);
      setCopiedReplyToken(true);
      window.setTimeout(() => setCopiedReplyToken(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  if (!entry) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="paper-panel rounded-[16px] p-6 text-center">
          <h1 className="text-[20px] font-medium text-[#1F1B16]">
            Project not found in this session
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[#5E554A]">
            Guest projects stay in this browser tab&apos;s memory, so reloading or
            opening a link in a new tab clears them. Sign in or use the Demo
            account to save projects across reloads in this browser.
          </p>

          {replyParam && (
            <div
              role="note"
              className="mt-5 rounded-[12px] border border-[#1D4ED8]/25 bg-[#EFF6FF]/70 p-4 text-left text-[13px] text-[#1F1B16]"
            >
              <p className="font-medium text-[#1D4ED8]">
                Have the original guest project open in another tab?
              </p>
              <p className="mt-1 leading-relaxed text-[#5E554A]">
                Copy this reply token and paste it into{" "}
                <strong>Enter Answers</strong> inside your already-open project
                without reloading that page.
              </p>
              {decodedReturnReply && decodedReturnReply.answers.length > 0 && (
                <ul className="mt-2.5 space-y-1 rounded-[8px] border border-[#1F1B16]/10 bg-white px-3 py-2 font-mono text-[11px] text-[#5E554A]">
                  {decodedReturnReply.answers
                    .filter((a) => a.answer.trim().length > 0)
                    .slice(0, 3)
                    .map((a, idx) => (
                      <li key={`${a.questionId}_${idx}`} className="truncate">
                        • {a.answer}
                      </li>
                    ))}
                </ul>
              )}
              <button
                type="button"
                onClick={() => void copyReplyForOpenTab()}
                className="btn-primary mt-3 inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3.5 text-[12px] font-medium"
              >
                {copiedReplyToken ? <Check size={14} /> : <Copy size={14} />}
                <span>
                  {copiedReplyToken
                    ? "Copied reply token!"
                    : "Copy reply token for open tab"}
                </span>
              </button>
            </div>
          )}

          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link
              to="/"
              className="btn-primary inline-flex h-10 items-center rounded-[8px] px-5 text-[14px] font-medium"
            >
              Start new brief
            </Link>
            <Link
              to="/history"
              className="btn-secondary inline-flex h-10 items-center rounded-[8px] px-5 text-[14px] font-medium"
            >
              View history
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { brief, submittedText, warnings, messages } = entry;
  const selectedContradiction =
    brief.contradictions.find((c) => c.id === selectedContradictionId) ?? null;

  const confirmedCount = brief.findings.filter((f) => f.status === "CONFIRMED").length;
  const unclearCount = brief.findings.filter((f) => f.status === "UNCLEAR").length;
  const missingCount = brief.findings.filter((f) => f.status === "MISSING").length;
  const pendingReviewCount = (brief.pendingAnswerReviews ?? []).filter(
    (item) => item.status === "pending"
  ).length;
  const pendingChangeCandidates =
    pendingChangeCandidatesByProject[entry.id] ?? [];

  const handleCheckChangeRequest = async (newMessage: string) => {
    setChangeRequestError(null);
    setChangeRequestStatus(null);
    setIsCheckingChangeRequest(true);
    try {
      const res = await checkChangeRequest(entry.id, newMessage);
      if (!res.ok) {
        setChangeRequestError(res.error);
        return;
      }
      if (res.isDuplicateMessage) {
        setChangeRequestStatus(
          "This message has already been checked against the locked scope."
        );
        return;
      }
      if (res.items.length === 0) {
        setChangeRequestStatus("No scope-related request found");
        return;
      }
      setPendingChangeCandidatesByProject((prev) => ({
        ...prev,
        [entry.id]: res.items,
      }));
    } finally {
      setIsCheckingChangeRequest(false);
    }
  };

  return (
    <div className="space-y-4">
      <ScopeClarityMeter
        findings={brief.findings}
        provider={entry.provider ?? provider}
        questionCount={brief.questions.length}
        pendingReviewCount={pendingReviewCount}
      />

      {brief.lockedScope && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#166534]/20 bg-[#F0FDF4]/80 px-4 py-2 text-[12px] text-[#166534]">
          <span className="font-medium">
            Scope locked on {brief.lockedScope.lockedAt.slice(0, 10)}
          </span>
          <span className="font-mono text-[11px]">
            {formatChangeRequestCounter(brief.changeRequests)}
          </span>
        </div>
      )}

      {warnings.length > 0 && (
        <div
          role="alert"
          className="rounded-[12px] border border-[#B45309]/25 bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#B45309]"
        >
          <p className="font-medium">Analysis and verification notices</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-[12px] border border-[#B91C1C]/20 bg-[#FEF2F2] px-4 py-3 text-[13px] font-medium text-[#B91C1C]"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="min-w-0 space-y-4">
          <ProjectThreadPanel
            messages={messages}
            isLoading={isLoading}
            onAddFollowUpMessage={(reply) => addFollowUpMessage(entry.id, reply)}
          />

          <HighlightableRequest
            originalText={submittedText}
            sourceType={brief.sourceType}
            selectedFinding={null}
            selectedContradiction={selectedContradiction}
            onClearSelection={() => setSelectedContradictionId(null)}
          />

          <ContradictionsPanel
            contradictions={brief.contradictions}
            selectedContradictionId={selectedContradictionId}
            onSelectContradiction={(id) => setSelectedContradictionId(id)}
          />

          <ScopeDiffPanel
            projectId={entry.id}
            originalMessage={submittedText}
            brief={brief}
            scopeDiffs={entry.scopeDiffs ?? []}
            clientFeedbacks={entry.clientFeedbacks ?? []}
            canPersistSnapshot={Boolean(currentUser)}
            onImportReply={(rawOrReply) =>
              importClarificationReply(entry.id, rawOrReply)
            }
            onDecidePendingAnswer={(reviewItemId, decision, confirmedWording) =>
              decidePendingClarificationAnswer(
                entry.id,
                reviewItemId,
                decision,
                confirmedWording
              )
            }
          />

          <ChangeRequestPanel
            brief={brief}
            provider={entry.provider ?? provider}
            strategy={strategy}
            isChecking={isCheckingChangeRequest}
            pendingCandidates={pendingChangeCandidates}
            statusMessage={changeRequestStatus}
            errorMessage={changeRequestError}
            onLockScope={() => {
              setChangeRequestError(null);
              setChangeRequestStatus(null);
              lockScope(entry.id);
            }}
            onUnlockScope={() => {
              setChangeRequestError(null);
              setChangeRequestStatus(null);
              setPendingChangeCandidatesByProject((prev) => ({
                ...prev,
                [entry.id]: [],
              }));
              unlockScope(entry.id);
            }}
            onCheckMessage={handleCheckChangeRequest}
            onDecideCandidate={(item, decision, customTitle) => {
              decideChangeRequestItem(entry.id, item, decision, customTitle);
              setPendingChangeCandidatesByProject((prev) => ({
                ...prev,
                [entry.id]: (prev[entry.id] ?? []).filter(
                  (c) => c.id !== item.id
                ),
              }));
            }}
          />

          <section className="paper-panel flex flex-wrap items-center justify-between gap-3 rounded-[16px] px-4 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[#1F1B16]/10 bg-[#EFE9DF]/70 text-[#1F1B16]">
                <FileSearch size={17} strokeWidth={1.6} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-[14px] font-medium text-[#1F1B16]">
                  Evidence findings ({brief.findings.length})
                </h2>
                <p className="font-mono text-[12px] text-[#5E554A]">
                  {confirmedCount} confirmed · {unclearCount} unclear · {missingCount} missing
                </p>
              </div>
            </div>
            <Link
              to={`/project/${entry.id}/evidence`}
              className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3.5 text-[13px] font-medium"
            >
              <span>View evidence</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </section>
        </div>

        <div className="min-w-0 lg:sticky lg:top-20">
          <BriefEditor
            brief={brief}
            provider={entry.provider ?? provider}
            onUpdateTitle={(projectTitle) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                projectTitle,
                titleEditedByUser: true,
              }))
            }
            onUpdateSummary={(summary) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                summary,
                summaryEditedByUser: true,
              }))
            }
            onToggleChecklistItem={(id) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                checklist: prev.checklist.map((c) =>
                  c.id === id ? { ...c, completed: !c.completed } : c
                ),
              }))
            }
            onUpdateChecklistTitle={(id, title) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                checklist: prev.checklist.map((c) =>
                  c.id === id ? { ...c, title, origin: "user" } : c
                ),
              }))
            }
            onAddChecklistItem={(title) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                checklist: [
                  ...prev.checklist,
                  {
                    id: `uc${prev.checklist.length + 1}`,
                    title,
                    findingIds: [],
                    origin: "user",
                    completed: false,
                  },
                ],
              }))
            }
            onSelectFinding={(fid) =>
              navigate(`/project/${entry.id}/evidence?finding=${encodeURIComponent(fid)}`)
            }
            onUpdateQuestion={(id, patch: Partial<RankedQuestion>) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                questions: prev.questions.map((q) =>
                  q.id === id ? { ...q, ...patch, origin: "user" } : q
                ),
              }))
            }
            onAddQuestion={(
              question: string,
              blockerLevel: BlockerLevel,
              rationale: string
            ) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                questions: [
                  ...prev.questions,
                  {
                    id: `uq${prev.questions.length + 1}`,
                    rank: prev.questions.length + 1,
                    question,
                    blockerLevel,
                    rationale,
                    origin: "user",
                  },
                ],
              }))
            }
            onMoveQuestion={(index, direction) =>
              updateProjectBrief(entry.id, (prev) => {
                const targetIndex = index + direction;
                if (targetIndex < 0 || targetIndex >= prev.questions.length) {
                  return prev;
                }
                const next = [...prev.questions];
                const current = next[index]!;
                const swapped = next[targetIndex]!;
                next[index] = swapped;
                next[targetIndex] = current;
                return {
                  ...prev,
                  questions: next.map((q, idx) => ({ ...q, rank: idx + 1 })),
                };
              })
            }
            onUpdateUpcomingQuestion={(id, patch: Partial<UpcomingQuestion>) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                upcomingQuestions: prev.upcomingQuestions.map((uq) =>
                  uq.id === id ? { ...uq, ...patch, origin: "user" } : uq
                ),
              }))
            }
            onAddUpcomingQuestion={(phase, question, triggerCondition) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                upcomingQuestions: [
                  ...prev.upcomingQuestions,
                  {
                    id: `user_uq_${prev.upcomingQuestions.length + 1}`,
                    phase,
                    question,
                    triggerCondition,
                    origin: "user",
                  },
                ],
              }))
            }
            onToggleManualVerification={(id) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                manualVerifications: prev.manualVerifications.map((mv) =>
                  mv.id === id ? { ...mv, completed: !mv.completed } : mv
                ),
              }))
            }
            onUpdateManualVerification={(
              id,
              patch: Partial<ManualVerificationItem>
            ) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                manualVerifications: prev.manualVerifications.map((mv) =>
                  mv.id === id ? { ...mv, ...patch, origin: "user" } : mv
                ),
              }))
            }
            onAddManualVerification={(kind, title, rationale) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                manualVerifications: [
                  ...prev.manualVerifications,
                  {
                    id: `user_mv_${prev.manualVerifications.length + 1}`,
                    kind,
                    title,
                    rationale,
                    completed: false,
                    origin: "user",
                  },
                ],
              }))
            }
            onAddMilestone={(phase, deliverables, estimate) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                milestones: [
                  ...prev.milestones,
                  {
                    id: `ms_${Date.now()}_${prev.milestones.length + 1}`,
                    phase,
                    deliverables,
                    estimate,
                    origin: "user",
                  },
                ],
              }))
            }
            onRemoveMilestone={(id) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                milestones: prev.milestones.filter((m) => m.id !== id),
              }))
            }
            onAddExclusion={(label, rationale) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                exclusions: [
                  ...prev.exclusions,
                  {
                    id: `ex_${Date.now()}_${prev.exclusions.length + 1}`,
                    label,
                    rationale,
                    origin: "user",
                  },
                ],
              }))
            }
            onRemoveExclusion={(id) =>
              updateProjectBrief(entry.id, (prev) => ({
                ...prev,
                exclusions: prev.exclusions.filter((ex) => ex.id !== id),
              }))
            }
          />
        </div>
      </div>
    </div>
  );
}
