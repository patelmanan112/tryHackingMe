import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import type {
  BlockerLevel,
  ChecklistItem,
  ManualVerificationItem,
  RankedQuestion,
  UpcomingQuestion,
} from "../../../shared/schema.js";
import {
  formatBriefAsMarkdown,
  formatQuestionsForCopy,
  type EditableBriefState,
} from "../utils/formatCopy.js";
import {
  buildShareableClientNotes,
  downloadConfirmedBriefDocx,
  downloadConfirmedBriefPdf,
} from "../utils/exportBriefDocs.js";

interface BriefEditorProps {
  brief: EditableBriefState;
  provider: ProviderPublicInfo;
  onUpdateTitle: (title: string) => void;
  onUpdateSummary: (summary: string) => void;
  onToggleChecklistItem: (id: string) => void;
  onUpdateChecklistTitle: (id: string, title: string) => void;
  onAddChecklistItem: (title: string) => void;
  onSelectFinding: (findingId: string) => void;
  onUpdateQuestion: (id: string, patch: Partial<RankedQuestion>) => void;
  onAddQuestion: (
    question: string,
    blockerLevel: BlockerLevel,
    rationale: string
  ) => void;
  onMoveQuestion: (index: number, direction: -1 | 1) => void;
  onUpdateUpcomingQuestion: (
    id: string,
    patch: Partial<UpcomingQuestion>
  ) => void;
  onAddUpcomingQuestion: (
    phase: string,
    question: string,
    triggerCondition: string
  ) => void;
  onToggleManualVerification: (id: string) => void;
  onUpdateManualVerification: (
    id: string,
    patch: Partial<ManualVerificationItem>
  ) => void;
  onAddManualVerification: (
    kind: "verify" | "action",
    title: string,
    rationale: string
  ) => void;
  onAddMilestone: (phase: string, deliverables: string, estimate: string) => void;
  onRemoveMilestone: (id: string) => void;
  onAddExclusion: (label: string, rationale: string) => void;
  onRemoveExclusion: (id: string) => void;
}

type EditorTab = "questions" | "checklist" | "plan" | "markdown";

const BLOCKER_BADGES: Record<BlockerLevel, { label: string; className: string }> = {
  critical: {
    label: "Critical",
    className: "border-[#B91C1C]/20 bg-[#FEF2F2] text-[#B91C1C]",
  },
  high: {
    label: "High",
    className: "border-[#B45309]/25 bg-[#FFFBEB] text-[#B45309]",
  },
  medium: {
    label: "Medium",
    className: "border-[#1D4ED8]/20 bg-[#EFF6FF] text-[#1D4ED8]",
  },
  low: {
    label: "Low",
    className: "border-[#1F1B16]/12 bg-[#EFE9DF] text-[#5E554A]",
  },
};

export function BriefEditor({
  brief,
  provider,
  onUpdateTitle,
  onUpdateSummary,
  onToggleChecklistItem,
  onUpdateChecklistTitle,
  onAddChecklistItem,
  onSelectFinding,
  onUpdateQuestion,
  onAddQuestion,
  onMoveQuestion,
  onUpdateUpcomingQuestion,
  onAddUpcomingQuestion,
  onToggleManualVerification,
  onUpdateManualVerification,
  onAddManualVerification,
  onAddMilestone,
  onRemoveMilestone,
  onAddExclusion,
  onRemoveExclusion,
}: BriefEditorProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>("questions");
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  const [trackedQuestions, setTrackedQuestions] = useState<Record<string, boolean>>({});
  const [showAllQuestions, setShowAllQuestions] = useState(false);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [showAddQuestionForm, setShowAddQuestionForm] = useState(false);
  const [showAddUpcomingForm, setShowAddUpcomingForm] = useState(false);

  const [newChecklistTitle, setNewChecklistTitle] = useState("");
  const [editingChecklistId, setEditingChecklistId] = useState<string | null>(null);
  const [editingChecklistText, setEditingChecklistText] = useState("");

  const [newQuestionText, setNewQuestionText] = useState("");
  const [newQuestionBlocker, setNewQuestionBlocker] = useState<BlockerLevel>("high");
  const [newQuestionRationale, setNewQuestionRationale] = useState("");
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editingQuestionText, setEditingQuestionText] = useState("");

  const [newUpcomingPhase, setNewUpcomingPhase] = useState("Next call");
  const [newUpcomingQuestion, setNewUpcomingQuestion] = useState("");
  const [newUpcomingTrigger, setNewUpcomingTrigger] = useState("");
  const [editingUpcomingId, setEditingUpcomingId] = useState<string | null>(null);
  const [editingUpcomingText, setEditingUpcomingText] = useState("");

  const [newManualKind, setNewManualKind] = useState<"verify" | "action">("verify");
  const [newManualTitle, setNewManualTitle] = useState("");
  const [newManualRationale, setNewManualRationale] = useState("");
  const [editingManualId, setEditingManualId] = useState<string | null>(null);
  const [editingManualText, setEditingManualText] = useState("");
  const [showAddManualForm, setShowAddManualForm] = useState(false);

  const [newMilestonePhase, setNewMilestonePhase] = useState("Phase 1 · Setup");
  const [newMilestoneDeliverables, setNewMilestoneDeliverables] = useState("");
  const [newMilestoneEstimate, setNewMilestoneEstimate] = useState("2 days");
  const [showAddMilestoneForm, setShowAddMilestoneForm] = useState(false);

  const [newExclusionLabel, setNewExclusionLabel] = useState("");
  const [newExclusionRationale, setNewExclusionRationale] = useState("");
  const [showAddExclusionForm, setShowAddExclusionForm] = useState(false);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(`${label} copied`);
    } catch {
      setCopyFeedback("Clipboard unavailable — open Markdown tab to copy");
    }
    window.setTimeout(() => setCopyFeedback(null), 3000);
  };

  const markdownOutput = formatBriefAsMarkdown(brief, { provider });

  const downloadMarkdown = () => {
    const slug =
      brief.projectTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "project-brief";
    const blob = new Blob([markdownOutput], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setCopyFeedback("Downloaded .md brief");
    window.setTimeout(() => setCopyFeedback(null), 3000);
  };

  const handleDownloadDocx = async () => {
    try {
      await downloadConfirmedBriefDocx(brief, { provider });
      setCopyFeedback("Downloaded confirmed scope & client notes (.docx)");
    } catch {
      setCopyFeedback("Could not generate .docx file");
    }
    window.setTimeout(() => setCopyFeedback(null), 3000);
  };

  const handleDownloadPdf = async () => {
    try {
      await downloadConfirmedBriefPdf(brief, { provider });
      setCopyFeedback("Downloaded confirmed scope & client notes (.pdf)");
    } catch {
      setCopyFeedback("Could not generate .pdf file");
    }
    window.setTimeout(() => setCopyFeedback(null), 3000);
  };

  const handleAddChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChecklistTitle.trim()) return;
    onAddChecklistItem(newChecklistTitle.trim());
    setNewChecklistTitle("");
  };

  const saveChecklistEdit = (item: ChecklistItem) => {
    if (editingChecklistText.trim()) {
      onUpdateChecklistTitle(item.id, editingChecklistText.trim());
    }
    setEditingChecklistId(null);
  };

  const handleAddQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim()) return;
    onAddQuestion(
      newQuestionText.trim(),
      newQuestionBlocker,
      newQuestionRationale.trim() || "Added by team for client clarification."
    );
    setNewQuestionText("");
    setNewQuestionRationale("");
    setShowAddQuestionForm(false);
  };

  const saveQuestionEdit = (q: RankedQuestion) => {
    if (editingQuestionText.trim()) {
      onUpdateQuestion(q.id, {
        question: editingQuestionText.trim(),
        origin: "user",
      });
    }
    setEditingQuestionId(null);
  };

  const handleAddUpcoming = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUpcomingQuestion.trim()) return;
    onAddUpcomingQuestion(
      newUpcomingPhase.trim() || "Next call",
      newUpcomingQuestion.trim(),
      newUpcomingTrigger.trim() || "Once initial scope is agreed"
    );
    setNewUpcomingQuestion("");
    setNewUpcomingTrigger("");
    setShowAddUpcomingForm(false);
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newManualTitle.trim()) return;
    onAddManualVerification(
      newManualKind,
      newManualTitle.trim(),
      newManualRationale.trim() || "Added manually for personal verification."
    );
    setNewManualTitle("");
    setNewManualRationale("");
    setShowAddManualForm(false);
  };

  const handleAddMilestoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMilestoneDeliverables.trim()) return;
    onAddMilestone(
      newMilestonePhase.trim() || "Phase",
      newMilestoneDeliverables.trim(),
      newMilestoneEstimate.trim() || "TBD"
    );
    setNewMilestoneDeliverables("");
    setShowAddMilestoneForm(false);
  };

  const handleAddExclusionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExclusionLabel.trim()) return;
    onAddExclusion(
      newExclusionLabel.trim(),
      newExclusionRationale.trim() || "Explicitly excluded unless quoted separately."
    );
    setNewExclusionLabel("");
    setNewExclusionRationale("");
    setShowAddExclusionForm(false);
  };

  const visibleQuestions = showAllQuestions
    ? brief.questions
    : brief.questions.slice(0, 3);
  const hiddenCount = Math.max(0, brief.questions.length - 3);
  const askedCount = brief.questions.filter((q) => trackedQuestions[q.id]).length;
  const doneChecklist = brief.checklist.filter((c) => c.completed).length;
  const planCount =
    brief.manualVerifications.length +
    brief.milestones.length +
    brief.exclusions.length;

  return (
    <section
      aria-labelledby="brief-editor-heading"
      className="paper-panel overflow-hidden rounded-[16px]"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
        <div>
          <h2 id="brief-editor-heading" className="text-[15px] font-medium text-[#1F1B16]">
            Draft brief and question tracker
          </h2>
          <p className="font-mono text-[12px] text-[#5E554A]">
            {askedCount}/{brief.questions.length} questions asked ·{" "}
            {doneChecklist}/{brief.checklist.length} deliverables checked
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              copyText(
                formatQuestionsForCopy(brief.questions, brief.upcomingQuestions),
                "Questions"
              )
            }
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
          >
            <Copy size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
            <span>Copy questions</span>
          </button>
          <button
            type="button"
            onClick={() =>
              copyText(buildShareableClientNotes(brief), "Client share notes")
            }
            title="Copy polite confirmed points & open questions note ready to send to the client"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
          >
            <Copy size={15} strokeWidth={1.5} className="text-[#1D4ED8]" aria-hidden="true" />
            <span>Client notes</span>
          </button>
          <button
            type="button"
            onClick={() => copyText(markdownOutput, "Brief")}
            className="btn-primary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
          >
            <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>Copy brief</span>
          </button>
          <button
            type="button"
            onClick={downloadMarkdown}
            title="Download brief as Markdown"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 font-mono text-[12px] font-medium"
          >
            <Download size={15} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
            <span>.md</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadDocx()}
            title="Download confirmed client scope & shareable notes as Word (.docx)"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 font-mono text-[12px] font-medium"
          >
            <Download size={15} strokeWidth={1.5} className="text-[#1D4ED8]" aria-hidden="true" />
            <span>.docx</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            title="Download confirmed client scope & shareable notes as PDF (.pdf)"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 font-mono text-[12px] font-medium"
          >
            <Download size={15} strokeWidth={1.5} className="text-[#B91C1C]" aria-hidden="true" />
            <span>.pdf</span>
          </button>
        </div>
      </div>

      {copyFeedback && (
        <div
          aria-live="polite"
          className="flex items-center gap-2 border-b border-[#166534]/20 bg-[#F0FDF4] px-4 py-2 text-[12px] font-medium text-[#166534]"
        >
          <Check size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>{copyFeedback}</span>
        </div>
      )}

      {/* Title & Summary */}
      <div className="space-y-3 border-b border-[#1F1B16]/[0.08] px-4 py-4">
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label
              htmlFor="brief-title-input"
              className="text-[12px] font-medium text-[#5E554A]"
            >
              Project title
            </label>
            {brief.titleEditedByUser && (
              <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                User-edited
              </span>
            )}
          </div>
          <input
            id="brief-title-input"
            type="text"
            value={brief.projectTitle}
            onChange={(e) => onUpdateTitle(e.target.value)}
            className="h-10 w-full rounded-[8px] border border-[#1F1B16]/12 bg-[#F7F4EE] px-3 text-[16px] font-medium text-[#1F1B16] transition-colors duration-150 focus:border-[#1D4ED8] focus:bg-[#FDFBF7] focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label
              htmlFor="brief-summary-input"
              className="text-[12px] font-medium text-[#5E554A]"
            >
              Summary
            </label>
            {brief.summaryEditedByUser && (
              <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                User-edited
              </span>
            )}
          </div>
          <textarea
            id="brief-summary-input"
            rows={2}
            value={brief.summary}
            onChange={(e) => onUpdateSummary(e.target.value)}
            className="w-full rounded-[8px] border border-[#1F1B16]/12 bg-[#F7F4EE] px-3 py-2 text-[14px] leading-relaxed text-[#5E554A] transition-colors duration-150 focus:border-[#1D4ED8] focus:bg-[#FDFBF7] focus:text-[#1F1B16] focus:outline-none"
          />
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Brief sections"
        className="flex border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/45 px-3 pt-2"
      >
        {(
          [
            { id: "questions", label: `Questions (${brief.questions.length})` },
            { id: "checklist", label: `Checklist (${brief.checklist.length})` },
            { id: "plan", label: `Verify & plan (${planCount})` },
            { id: "markdown", label: "Markdown" },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`relative rounded-t-[8px] px-3.5 py-2 text-[13px] font-medium transition-colors duration-150 ${
                active
                  ? "border border-b-0 border-[#1F1B16]/12 bg-[#FDFBF7] text-[#1F1B16]"
                  : "text-[#5E554A] hover:text-[#1F1B16]"
              }`}
            >
              <span>{tab.label}</span>
              {active && (
                <span className="absolute inset-x-3 bottom-0 h-0.5 bg-[#1D4ED8]" />
              )}
            </button>
          );
        })}
      </div>

      <div className="p-4">
        {/* TAB 1: RANKED QUESTIONS */}
        {activeTab === "questions" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] text-[#5E554A]">
                Top blockers ranked first. Check off questions as you ask them.
              </p>
              <button
                type="button"
                onClick={() => setShowAddQuestionForm((p) => !p)}
                className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
              >
                {showAddQuestionForm ? (
                  <X size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
                ) : (
                  <Plus size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
                )}
                <span>{showAddQuestionForm ? "Cancel" : "Add question"}</span>
              </button>
            </div>

            {showAddQuestionForm && (
              <form
                onSubmit={handleAddQuestion}
                className="paper-raised space-y-2 rounded-[12px] p-3.5"
              >
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    aria-label="New question text"
                    value={newQuestionText}
                    onChange={(e) => setNewQuestionText(e.target.value)}
                    placeholder="Question for the client"
                    className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 text-[13px]"
                  />
                  <select
                    aria-label="Blocker level"
                    value={newQuestionBlocker}
                    onChange={(e) =>
                      setNewQuestionBlocker(e.target.value as BlockerLevel)
                    }
                    className="h-9 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label="Rationale"
                    value={newQuestionRationale}
                    onChange={(e) => setNewQuestionRationale(e.target.value)}
                    placeholder="Why this matters (optional)"
                    className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 text-[13px]"
                  />
                  <button
                    type="submit"
                    className="btn-primary h-9 rounded-[8px] px-4 text-[13px] font-medium"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}

            {brief.questions.length === 0 ? (
              <p className="rounded-[8px] border border-dashed border-[#1F1B16]/15 p-4 text-center text-[13px] text-[#7B7266]">
                {(brief.answeredQuestions?.length ?? 0) > 0
                  ? "All blocking questions have been answered by the client below."
                  : "No clarifying questions generated."}
              </p>
            ) : (
              <ol className="space-y-2">
                {visibleQuestions.map((q, index) => {
                  const blocker = BLOCKER_BADGES[q.blockerLevel];
                  const isEditing = editingQuestionId === q.id;
                  const isAsked = Boolean(trackedQuestions[q.id]);

                  return (
                    <li
                      key={q.id}
                      className={`rounded-[12px] border p-3.5 transition-colors duration-150 ${
                        isAsked
                          ? "border-[#166534]/20 bg-[#F0FDF4]/60"
                          : "border-[#1F1B16]/[0.09] bg-[#FDFBF7] hover:bg-[#EFE9DF]/35"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          id={`q-track-${q.id}`}
                          type="checkbox"
                          checked={isAsked}
                          onChange={() =>
                            setTrackedQuestions((prev) => ({
                              ...prev,
                              [q.id]: !prev[q.id],
                            }))
                          }
                          title="Mark question as asked or resolved"
                          className="mt-1 h-4 w-4 rounded-[4px] border-[#1F1B16]/25 accent-[#1F1B16]"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[12px] text-[#7B7266]">
                                #{index + 1}
                              </span>
                              <span
                                className={`rounded-[6px] border px-2 py-0.5 font-mono text-[12px] font-medium ${blocker.className}`}
                              >
                                {blocker.label}
                              </span>
                              {isAsked && (
                                <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#166534]/20 bg-[#DCFCE7] px-2 py-0.5 font-mono text-[12px] text-[#166534]">
                                  <Check size={14} strokeWidth={1.5} aria-hidden="true" />
                                  Asked
                                </span>
                              )}
                              {q.origin === "user" && (
                                <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                                  User-edited
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 text-[#5E554A]">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => onMoveQuestion(index, -1)}
                                aria-label={`Move question ${index + 1} up`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] hover:bg-[#EFE9DF] disabled:opacity-30"
                              >
                                <ArrowUp size={15} strokeWidth={1.5} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={index === brief.questions.length - 1}
                                onClick={() => onMoveQuestion(index, 1)}
                                aria-label={`Move question ${index + 1} down`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] hover:bg-[#EFE9DF] disabled:opacity-30"
                              >
                                <ArrowDown size={15} strokeWidth={1.5} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingQuestionId(null);
                                  } else {
                                    setEditingQuestionId(q.id);
                                    setEditingQuestionText(q.question);
                                  }
                                }}
                                className="inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[12px] hover:bg-[#EFE9DF] hover:text-[#1F1B16]"
                              >
                                <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                                <span>{isEditing ? "Cancel" : "Edit"}</span>
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="mt-2 flex gap-2">
                              <input
                                type="text"
                                aria-label="Edit question text"
                                value={editingQuestionText}
                                onChange={(e) => setEditingQuestionText(e.target.value)}
                                className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 text-[13px]"
                              />
                              <button
                                type="button"
                                onClick={() => saveQuestionEdit(q)}
                                className="btn-primary h-9 rounded-[8px] px-3.5 text-[12px] font-medium"
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <label
                              htmlFor={`q-track-${q.id}`}
                              className={`mt-1.5 block text-[14px] font-medium leading-snug ${
                                isAsked ? "text-[#7B7266] line-through" : "text-[#1F1B16]"
                              }`}
                            >
                              {q.question}
                            </label>
                          )}

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-[#5E554A]">
                            <span>{q.rationale}</span>
                            {q.findingId && (
                              <button
                                type="button"
                                onClick={() => onSelectFinding(q.findingId!)}
                                className="keycap font-mono font-medium text-[#1D4ED8] hover:bg-[#EFF6FF]"
                              >
                                Trace {q.findingId.toUpperCase()}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllQuestions((p) => !p)}
                className="btn-secondary h-9 w-full rounded-[8px] border-dashed text-[13px] font-medium"
              >
                {showAllQuestions
                  ? "Show top 3 questions only"
                  : `Show ${hiddenCount} more question${hiddenCount === 1 ? "" : "s"}`}
              </button>
            )}

            {(brief.answeredQuestions?.length ?? 0) > 0 && (
              <div className="space-y-2.5 rounded-[12px] border border-[#166534]/20 bg-[#F0FDF4]/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[13px] font-medium text-[#166534]">
                    Client answers &amp; message ({brief.answeredQuestions!.length})
                  </h3>
                  <span className="font-mono text-[11px] text-[#166534]">
                    Added from client reply
                  </span>
                </div>
                <ul className="space-y-2">
                  {brief.answeredQuestions!.map((ans) => (
                    <li
                      key={ans.id}
                      className="rounded-[10px] border border-[#166534]/15 bg-white p-3 text-[13px]"
                    >
                      <p className="text-[12px] font-medium text-[#5E554A]">
                        Q: {ans.question}
                      </p>
                      <p className="mt-1 font-medium text-[#1F1B16]">
                        Client answer: {ans.answer}
                      </p>
                      {ans.clientMessage && (
                        <p className="mt-1 rounded-[6px] bg-[#F7F4EE] px-2.5 py-1.5 text-[12px] text-[#5E554A]">
                          Client message: {ans.clientMessage}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#7B7266]">
                        {ans.clientName && <span>From: {ans.clientName}</span>}
                        {ans.findingId && (
                          <button
                            type="button"
                            onClick={() => onSelectFinding(ans.findingId!)}
                            className="keycap font-mono font-medium text-[#1D4ED8] hover:bg-[#EFF6FF]"
                          >
                            Trace {ans.findingId.toUpperCase()}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Collapsible Upcoming / Next-Call Questions */}
            <div className="border-t border-[#1F1B16]/[0.08] pt-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowUpcoming((p) => !p)}
                  aria-expanded={showUpcoming}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5E554A] hover:text-[#1F1B16]"
                >
                  {showUpcoming ? (
                    <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
                  )}
                  <span>
                    Upcoming questions ({brief.upcomingQuestions.length})
                  </span>
                </button>
                {showUpcoming && (
                  <button
                    type="button"
                    onClick={() => setShowAddUpcomingForm((p) => !p)}
                    className="text-[12px] font-medium text-[#1D4ED8] hover:underline"
                  >
                    {showAddUpcomingForm ? "Cancel" : "Add upcoming"}
                  </button>
                )}
              </div>

              {showUpcoming && (
                <div className="mt-3 space-y-2">
                  {showAddUpcomingForm && (
                    <form
                      onSubmit={handleAddUpcoming}
                      className="paper-raised space-y-2 rounded-[12px] p-3"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          aria-label="Phase"
                          value={newUpcomingPhase}
                          onChange={(e) => setNewUpcomingPhase(e.target.value)}
                          placeholder="Phase"
                          className="h-9 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px] sm:w-32"
                        />
                        <input
                          type="text"
                          aria-label="Upcoming question"
                          value={newUpcomingQuestion}
                          onChange={(e) => setNewUpcomingQuestion(e.target.value)}
                          placeholder="Question for next call"
                          className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          aria-label="Trigger condition"
                          value={newUpcomingTrigger}
                          onChange={(e) => setNewUpcomingTrigger(e.target.value)}
                          placeholder="When to ask (optional)"
                          className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                        />
                        <button
                          type="submit"
                          className="btn-primary h-9 rounded-[8px] px-3.5 text-[12px] font-medium"
                        >
                          Add
                        </button>
                      </div>
                    </form>
                  )}

                  {brief.upcomingQuestions.map((uq) => {
                    const isEditing = editingUpcomingId === uq.id;
                    return (
                      <div
                        key={uq.id}
                        className="rounded-[12px] border border-[#1F1B16]/[0.09] bg-[#FDFBF7] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-[6px] border border-[#1D4ED8]/20 bg-[#EFF6FF] px-2 py-0.5 font-mono text-[12px] text-[#1D4ED8]">
                              {uq.phase}
                            </span>
                            {uq.origin === "user" && (
                              <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                                User-edited
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingUpcomingId(null);
                              } else {
                                setEditingUpcomingId(uq.id);
                                setEditingUpcomingText(uq.question);
                              }
                            }}
                            className="text-[12px] text-[#5E554A] hover:text-[#1F1B16]"
                          >
                            {isEditing ? "Cancel" : "Edit"}
                          </button>
                        </div>

                        {isEditing ? (
                          <div className="mt-2 flex gap-2">
                            <input
                              type="text"
                              value={editingUpcomingText}
                              onChange={(e) => setEditingUpcomingText(e.target.value)}
                              className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (editingUpcomingText.trim()) {
                                  onUpdateUpcomingQuestion(uq.id, {
                                    question: editingUpcomingText.trim(),
                                    origin: "user",
                                  });
                                }
                                setEditingUpcomingId(null);
                              }}
                              className="btn-primary h-9 rounded-[8px] px-3 text-[12px] font-medium"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[13px] font-medium text-[#1F1B16]">
                            {uq.question}
                          </p>
                        )}
                        <p className="mt-1 text-[12px] text-[#5E554A]">
                          When: {uq.triggerCondition}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: CONFIRMED DELIVERABLES CHECKLIST */}
        {activeTab === "checklist" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] text-[#5E554A]">
                Only client-confirmed findings enter the base checklist.
              </p>
              <span className="rounded-[6px] border border-[#166534]/20 bg-[#F0FDF4] px-2.5 py-0.5 font-mono text-[12px] text-[#166534]">
                Confirmed IDs only
              </span>
            </div>

            {brief.checklist.length === 0 ? (
              <p className="rounded-[8px] border border-dashed border-[#1F1B16]/15 p-4 text-center text-[13px] text-[#7B7266]">
                No confirmed deliverables yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {brief.checklist.map((item) => {
                  const isEditing = editingChecklistId === item.id;
                  return (
                    <li
                      key={item.id}
                      className="rounded-[12px] border border-[#1F1B16]/[0.09] bg-[#FDFBF7] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-1 items-start gap-2.5">
                          <input
                            id={`check-${item.id}`}
                            type="checkbox"
                            checked={item.completed}
                            onChange={() => onToggleChecklistItem(item.id)}
                            className="mt-0.5 h-4 w-4 rounded-[4px] border-[#1F1B16]/25 accent-[#1F1B16]"
                          />
                          <div className="flex-1">
                            {isEditing ? (
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  aria-label="Edit checklist item"
                                  value={editingChecklistText}
                                  onChange={(e) =>
                                    setEditingChecklistText(e.target.value)
                                  }
                                  className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => saveChecklistEdit(item)}
                                  className="btn-primary h-9 rounded-[8px] px-3 text-[12px] font-medium"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <label
                                htmlFor={`check-${item.id}`}
                                className={`block text-[13px] font-medium ${
                                  item.completed
                                    ? "text-[#7B7266] line-through"
                                    : "text-[#1F1B16]"
                                }`}
                              >
                                {item.title}
                              </label>
                            )}

                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {item.origin === "extracted" ? (
                                <span className="rounded-[6px] border border-[#166534]/20 bg-[#F0FDF4] px-2 py-0.5 font-mono text-[12px] text-[#166534]">
                                  Client-confirmed
                                </span>
                              ) : (
                                <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                                  User-added/edited · confirm with client
                                </span>
                              )}

                              {item.findingIds.map((fid) => (
                                <button
                                  key={fid}
                                  type="button"
                                  onClick={() => onSelectFinding(fid)}
                                  className="keycap font-mono font-medium text-[#1D4ED8] hover:bg-[#EFF6FF]"
                                >
                                  [{fid.toUpperCase()}]
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingChecklistId(null);
                            } else {
                              setEditingChecklistId(item.id);
                              setEditingChecklistText(item.title);
                            }
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[12px] text-[#5E554A] hover:bg-[#EFE9DF] hover:text-[#1F1B16]"
                        >
                          <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                          <span>{isEditing ? "Cancel" : "Edit"}</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <form onSubmit={handleAddChecklist} className="flex gap-2 pt-1">
              <input
                type="text"
                aria-label="Add custom checklist item"
                value={newChecklistTitle}
                onChange={(e) => setNewChecklistTitle(e.target.value)}
                placeholder="Add proposed checklist item"
                className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 text-[13px]"
              />
              <button
                type="submit"
                className="btn-secondary inline-flex h-9 items-center gap-1 rounded-[8px] px-3.5 text-[13px] font-medium"
              >
                <Plus size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
                <span>Add</span>
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: MANUAL VERIFICATIONS, MILESTONES & EXCLUSIONS */}
        {activeTab === "plan" && (
          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-medium text-[#1F1B16]">
                  Manual verifications and team tasks
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddManualForm((p) => !p)}
                  className="text-[12px] font-medium text-[#1D4ED8] hover:underline"
                >
                  {showAddManualForm ? "Cancel" : "Add task"}
                </button>
              </div>

              {showAddManualForm && (
                <form
                  onSubmit={handleAddManual}
                  className="paper-raised mb-3 space-y-2 rounded-[12px] p-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Manual item type"
                      value={newManualKind}
                      onChange={(e) =>
                        setNewManualKind(e.target.value as "verify" | "action")
                      }
                      className="h-9 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                    >
                      <option value="verify">Verify manually</option>
                      <option value="action">My action</option>
                    </select>
                    <input
                      type="text"
                      aria-label="Task title"
                      value={newManualTitle}
                      onChange={(e) => setNewManualTitle(e.target.value)}
                      placeholder="Check existing domain DNS or API fees"
                      className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      aria-label="Rationale"
                      value={newManualRationale}
                      onChange={(e) => setNewManualRationale(e.target.value)}
                      placeholder="Notes (optional)"
                      className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                    />
                    <button
                      type="submit"
                      className="btn-primary h-9 rounded-[8px] px-3.5 text-[12px] font-medium"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}

              <ul className="space-y-2">
                {brief.manualVerifications.map((mv) => {
                  const isEditing = editingManualId === mv.id;
                  return (
                    <li
                      key={mv.id}
                      className="rounded-[12px] border border-[#1F1B16]/[0.09] bg-[#FDFBF7] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-1 items-start gap-2.5">
                          <input
                            id={`mv-${mv.id}`}
                            type="checkbox"
                            checked={mv.completed}
                            onChange={() => onToggleManualVerification(mv.id)}
                            className="mt-0.5 h-4 w-4 rounded-[4px] border-[#1F1B16]/25 accent-[#1F1B16]"
                          />
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-[6px] border border-[#B45309]/25 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[12px] text-[#B45309]">
                                {mv.kind === "verify" ? "Verify" : "My action"}
                              </span>
                              {mv.origin === "user" && (
                                <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                                  User-added
                                </span>
                              )}
                              {mv.relatedFindingId && (
                                <button
                                  type="button"
                                  onClick={() => onSelectFinding(mv.relatedFindingId!)}
                                  className="keycap font-mono font-medium text-[#1D4ED8] hover:bg-[#EFF6FF]"
                                >
                                  Trace {mv.relatedFindingId.toUpperCase()}
                                </button>
                              )}
                            </div>
                            {isEditing ? (
                              <div className="mt-2 flex gap-2">
                                <input
                                  type="text"
                                  value={editingManualText}
                                  onChange={(e) => setEditingManualText(e.target.value)}
                                  className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingManualText.trim()) {
                                      onUpdateManualVerification(mv.id, {
                                        title: editingManualText.trim(),
                                        origin: "user",
                                      });
                                    }
                                    setEditingManualId(null);
                                  }}
                                  className="btn-primary h-9 rounded-[8px] px-3 text-[12px] font-medium"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <label
                                htmlFor={`mv-${mv.id}`}
                                className={`mt-1.5 block text-[13px] font-medium ${
                                  mv.completed
                                    ? "text-[#7B7266] line-through"
                                    : "text-[#1F1B16]"
                                }`}
                              >
                                {mv.title}
                              </label>
                            )}
                            <p className="mt-1 text-[12px] text-[#5E554A]">
                              {mv.rationale}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingManualId(null);
                            } else {
                              setEditingManualId(mv.id);
                              setEditingManualText(mv.title);
                            }
                          }}
                          className="text-[12px] text-[#5E554A] hover:text-[#1F1B16]"
                        >
                          {isEditing ? "Cancel" : "Edit"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Milestones */}
            <div className="border-t border-[#1F1B16]/[0.08] pt-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-[14px] font-medium text-[#1F1B16]">
                    Proposed milestones
                  </h3>
                  <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                    User-planned
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddMilestoneForm((p) => !p)}
                  className="text-[12px] font-medium text-[#1D4ED8] hover:underline"
                >
                  {showAddMilestoneForm ? "Cancel" : "Add phase"}
                </button>
              </div>

              {showAddMilestoneForm && (
                <form
                  onSubmit={handleAddMilestoneSubmit}
                  className="paper-raised mb-2.5 space-y-2 rounded-[12px] p-3"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      aria-label="Phase name"
                      value={newMilestonePhase}
                      onChange={(e) => setNewMilestonePhase(e.target.value)}
                      className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                    />
                    <input
                      type="text"
                      aria-label="Estimate"
                      value={newMilestoneEstimate}
                      onChange={(e) => setNewMilestoneEstimate(e.target.value)}
                      className="h-9 w-24 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      aria-label="Deliverables"
                      value={newMilestoneDeliverables}
                      onChange={(e) => setNewMilestoneDeliverables(e.target.value)}
                      placeholder="Phase deliverables"
                      className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                    />
                    <button
                      type="submit"
                      className="btn-primary h-9 rounded-[8px] px-3.5 text-[12px] font-medium"
                    >
                      Add
                    </button>
                  </div>
                </form>
              )}

              {brief.milestones.length > 0 && (
                <ul className="space-y-2">
                  {brief.milestones.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-[#1F1B16]/[0.09] bg-[#FDFBF7] px-3.5 py-2.5 text-[13px]"
                    >
                      <div>
                        <span className="font-medium text-[#1F1B16]">{m.phase}</span>{" "}
                        <span className="font-mono text-[12px] text-[#7B7266]">
                          ({m.estimate})
                        </span>{" "}
                        — <span className="text-[#5E554A]">{m.deliverables}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveMilestone(m.id)}
                        aria-label={`Remove ${m.phase}`}
                        className="text-[#7B7266] hover:text-[#B91C1C]"
                      >
                        <Trash2 size={15} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Out-of-Scope Exclusions */}
            <div className="border-t border-[#1F1B16]/[0.08] pt-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-[14px] font-medium text-[#1F1B16]">
                    Out-of-scope exclusions
                  </h3>
                  <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                    Confirm with client
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddExclusionForm((p) => !p)}
                  className="text-[12px] font-medium text-[#1D4ED8] hover:underline"
                >
                  {showAddExclusionForm ? "Cancel" : "Add exclusion"}
                </button>
              </div>

              {showAddExclusionForm && (
                <form
                  onSubmit={handleAddExclusionSubmit}
                  className="paper-raised mb-2.5 flex gap-2 rounded-[12px] p-3"
                >
                  <input
                    type="text"
                    aria-label="Excluded item"
                    value={newExclusionLabel}
                    onChange={(e) => setNewExclusionLabel(e.target.value)}
                    placeholder="Stock photos, ongoing hosting"
                    className="h-9 flex-1 rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                  />
                  <button
                    type="submit"
                    className="btn-primary h-9 rounded-[8px] px-3.5 text-[12px] font-medium"
                  >
                    Add
                  </button>
                </form>
              )}

              {brief.exclusions.length > 0 && (
                <ul className="space-y-2">
                  {brief.exclusions.map((ex) => (
                    <li
                      key={ex.id}
                      className="flex items-center justify-between gap-2 rounded-[12px] border border-[#1F1B16]/[0.09] bg-[#FDFBF7] px-3.5 py-2.5 text-[13px]"
                    >
                      <span className="text-[#1F1B16]">
                        <span className="font-medium">Excluded:</span>{" "}
                        <span className="text-[#5E554A]">{ex.label}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveExclusion(ex.id)}
                        aria-label={`Remove exclusion ${ex.label}`}
                        className="text-[#7B7266] hover:text-[#B91C1C]"
                      >
                        <Trash2 size={15} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: MARKDOWN PREVIEW */}
        {activeTab === "markdown" && (
          <div>
            <pre className="max-h-[30rem] overflow-auto whitespace-pre-wrap rounded-[12px] border border-[#1F1B16]/15 bg-[#1F1B16] p-4 font-mono text-[13px] leading-relaxed text-[#FDFBF7]">
              {markdownOutput}
            </pre>
          </div>
        )}
      </div>
    </section>
  );
}
