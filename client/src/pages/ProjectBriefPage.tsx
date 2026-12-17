import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type {
  BlockerLevel,
  Finding,
  ManualVerificationItem,
  RankedQuestion,
  UpcomingQuestion,
} from "../../../shared/schema.js";
import { BriefEditor } from "../components/BriefEditor.js";
import { ContradictionsPanel } from "../components/ContradictionsPanel.js";
import { FindingsSection } from "../components/FindingsSection.js";
import { HighlightableRequest } from "../components/HighlightableRequest.js";
import { ProjectThreadPanel } from "../components/ProjectThreadPanel.js";
import { ScopeClarityMeter } from "../components/ScopeClarityMeter.js";
import { ScopeDiffPanel } from "../components/ScopeDiffPanel.js";
import { useBriefSession } from "../context/BriefSessionContext.js";

export function ProjectBriefPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    history,
    provider,
    isLoading,
    errorMessage,
    setActiveProjectId,
    updateProjectBrief,
    importClarificationReply,
    addFollowUpMessage,
  } = useBriefSession();

  const entry = useMemo(
    () => history.find((item) => item.id === projectId) ?? null,
    [history, projectId]
  );

  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(
    () => entry?.brief.findings[0]?.id ?? null
  );
  const [selectedContradictionId, setSelectedContradictionId] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (entry) {
      setActiveProjectId(entry.id);
      setSelectedFindingId((prev) =>
        entry.brief.findings.some((f) => f.id === prev)
          ? prev
          : entry.brief.findings[0]?.id ?? null
      );
      setSelectedContradictionId(null);
    }
  }, [entry, setActiveProjectId]);

  const replyParam = searchParams.get("reply");
  useEffect(() => {
    if (!entry || !replyParam || typeof window === "undefined") return;
    importClarificationReply(entry.id, window.location.href);
    const next = new URLSearchParams(searchParams);
    next.delete("reply");
    setSearchParams(next, { replace: true });
  }, [entry, replyParam, importClarificationReply, searchParams, setSearchParams]);

  if (!entry) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="paper-panel rounded-[16px] p-6 text-center">
          <h1 className="text-[20px] font-medium text-[#1F1B16]">
            Project not found in this session
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[#5E554A]">
            BriefReady keeps all project briefs strictly in memory. Reloading the
            browser clears previous projects.
          </p>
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
  const selectedFinding =
    brief.findings.find((f) => f.id === selectedFindingId) ?? null;
  const selectedContradiction =
    brief.contradictions.find((c) => c.id === selectedContradictionId) ?? null;

  const handleUpdateFinding = (id: string, patch: Partial<Finding>) => {
    updateProjectBrief(entry.id, (prev) => {
      const updatedFindings = prev.findings.map((f) =>
        f.id === id ? { ...f, ...patch, origin: "user" as const } : f
      );
      const confirmedIds = new Set(
        updatedFindings
          .filter((f) => f.status === "CONFIRMED")
          .map((f) => f.id)
      );
      const updatedChecklist = prev.checklist.map((item) => {
        if (!item.findingIds.includes(id)) return item;
        return {
          ...item,
          findingIds: item.findingIds.filter((fid) => confirmedIds.has(fid)),
          origin: "user" as const,
        };
      });
      return {
        ...prev,
        findings: updatedFindings,
        checklist: updatedChecklist,
      };
    });
  };

  const handleAddUserFinding = (newFinding: Omit<Finding, "id" | "origin">) => {
    updateProjectBrief(entry.id, (prev) => {
      const newId = `u${prev.findings.length + 1}`;
      return {
        ...prev,
        findings: [
          ...prev.findings,
          { ...newFinding, id: newId, origin: "user" },
        ],
      };
    });
  };

  return (
    <div className="space-y-4">
      <ScopeClarityMeter
        findings={brief.findings}
        provider={entry.provider ?? provider}
        questionCount={brief.questions.length}
      />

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

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="space-y-4">
          <ProjectThreadPanel
            messages={messages}
            isLoading={isLoading}
            onAddFollowUpMessage={(reply) => addFollowUpMessage(entry.id, reply)}
          />

          <HighlightableRequest
            originalText={submittedText}
            sourceType={brief.sourceType}
            selectedFinding={selectedFinding}
            selectedContradiction={selectedContradiction}
            onClearSelection={() => {
              setSelectedFindingId(null);
              setSelectedContradictionId(null);
            }}
          />

          <ContradictionsPanel
            contradictions={brief.contradictions}
            selectedContradictionId={selectedContradictionId}
            onSelectContradiction={(id) => {
              setSelectedContradictionId(id);
              setSelectedFindingId(null);
            }}
          />

          <ScopeDiffPanel
            projectId={entry.id}
            brief={brief}
            scopeDiffs={entry.scopeDiffs ?? []}
            onImportReply={(rawOrReply) =>
              importClarificationReply(entry.id, rawOrReply)
            }
          />

          <FindingsSection
            findings={brief.findings}
            selectedFindingId={selectedFindingId}
            onSelectFinding={(id) => {
              setSelectedFindingId(id);
              setSelectedContradictionId(null);
            }}
            onUpdateFinding={handleUpdateFinding}
            onAddUserFinding={handleAddUserFinding}
          />
        </div>

        <div className="lg:sticky lg:top-20">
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
            onSelectFinding={(fid) => setSelectedFindingId(fid)}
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
