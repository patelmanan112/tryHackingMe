import { Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import type {
  BlockerLevel,
  ManualVerificationItem,
  RankedQuestion,
  UpcomingQuestion,
} from "../../../shared/schema.js";
import {
  buildShareableClientNotes,
  downloadConfirmedBriefDocx,
  downloadConfirmedBriefPdf,
} from "../utils/exportBriefDocs.js";
import {
  formatBriefAsMarkdown,
  formatQuestionsForCopy,
  type EditableBriefState,
} from "../utils/formatCopy.js";
import { BriefChecklistTab } from "./brief-editor/BriefChecklistTab.js";
import { BriefPlanTab } from "./brief-editor/BriefPlanTab.js";
import { BriefQuestionsTab } from "./brief-editor/BriefQuestionsTab.js";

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
  const [exportingKind, setExportingKind] = useState<"docx" | "pdf" | null>(null);
  const [trackedQuestions, setTrackedQuestions] = useState<Record<string, boolean>>({});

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
    if (exportingKind) return;
    setExportingKind("docx");
    try {
      await downloadConfirmedBriefDocx(brief, { provider });
      setCopyFeedback("Downloaded confirmed scope & client notes (.docx)");
    } catch {
      setCopyFeedback("Could not generate .docx file");
    } finally {
      setExportingKind(null);
    }
    window.setTimeout(() => setCopyFeedback(null), 3000);
  };

  const handleDownloadPdf = async () => {
    if (exportingKind) return;
    setExportingKind("pdf");
    try {
      await downloadConfirmedBriefPdf(brief, { provider });
      setCopyFeedback("Downloaded confirmed scope & client notes (.pdf)");
    } catch {
      setCopyFeedback("Could not generate .pdf file");
    } finally {
      setExportingKind(null);
    }
    window.setTimeout(() => setCopyFeedback(null), 3000);
  };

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
            disabled={exportingKind !== null}
            onClick={() => void handleDownloadDocx()}
            title="Download confirmed client scope & shareable notes as Word (.docx)"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 font-mono text-[12px] font-medium disabled:opacity-60"
          >
            <Download size={15} strokeWidth={1.5} className="text-[#1D4ED8]" aria-hidden="true" />
            <span>{exportingKind === "docx" ? "Exporting…" : ".docx"}</span>
          </button>
          <button
            type="button"
            disabled={exportingKind !== null}
            onClick={() => void handleDownloadPdf()}
            title="Download confirmed client scope & shareable notes as PDF (.pdf)"
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 font-mono text-[12px] font-medium disabled:opacity-60"
          >
            <Download size={15} strokeWidth={1.5} className="text-[#B91C1C]" aria-hidden="true" />
            <span>{exportingKind === "pdf" ? "Exporting…" : ".pdf"}</span>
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
            className="h-10 w-full rounded-[8px] border border-[#1F1B16]/12 bg-[#F7F4EE] px-3 text-[16px] font-medium text-[#1F1B16] transition-colors duration-150 focus:border-[#1D4ED8] focus:bg-[#FDFBF7]"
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
            className="w-full rounded-[8px] border border-[#1F1B16]/12 bg-[#F7F4EE] px-3 py-2 text-[14px] leading-relaxed text-[#5E554A] transition-colors duration-150 focus:border-[#1D4ED8] focus:bg-[#FDFBF7] focus:text-[#1F1B16]"
          />
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Brief sections"
        className="flex flex-wrap border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/45 px-3 pt-2"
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
              id={`brief-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`brief-tabpanel-${tab.id}`}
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

      <div
        role="tabpanel"
        id={`brief-tabpanel-${activeTab}`}
        aria-labelledby={`brief-tab-${activeTab}`}
        className="p-4"
      >
        {activeTab === "questions" && (
          <BriefQuestionsTab
            questions={brief.questions}
            upcomingQuestions={brief.upcomingQuestions}
            answeredQuestions={brief.answeredQuestions}
            trackedQuestions={trackedQuestions}
            onToggleTracked={(id) =>
              setTrackedQuestions((prev) => ({ ...prev, [id]: !prev[id] }))
            }
            onSelectFinding={onSelectFinding}
            onUpdateQuestion={onUpdateQuestion}
            onAddQuestion={onAddQuestion}
            onMoveQuestion={onMoveQuestion}
            onUpdateUpcomingQuestion={onUpdateUpcomingQuestion}
            onAddUpcomingQuestion={onAddUpcomingQuestion}
          />
        )}

        {activeTab === "checklist" && (
          <BriefChecklistTab
            checklist={brief.checklist}
            onToggleChecklistItem={onToggleChecklistItem}
            onUpdateChecklistTitle={onUpdateChecklistTitle}
            onAddChecklistItem={onAddChecklistItem}
            onSelectFinding={onSelectFinding}
          />
        )}

        {activeTab === "plan" && (
          <BriefPlanTab
            manualVerifications={brief.manualVerifications}
            milestones={brief.milestones}
            exclusions={brief.exclusions}
            onSelectFinding={onSelectFinding}
            onToggleManualVerification={onToggleManualVerification}
            onUpdateManualVerification={onUpdateManualVerification}
            onAddManualVerification={onAddManualVerification}
            onAddMilestone={onAddMilestone}
            onRemoveMilestone={onRemoveMilestone}
            onAddExclusion={onAddExclusion}
            onRemoveExclusion={onRemoveExclusion}
          />
        )}

        {activeTab === "markdown" && (
          <div>
            <pre className="max-h-[30rem] overflow-auto whitespace-pre-wrap break-words rounded-[12px] border border-[#1F1B16]/15 bg-[#1F1B16] p-4 font-mono text-[13px] leading-relaxed text-[#FDFBF7]">
              {markdownOutput}
            </pre>
          </div>
        )}
      </div>
    </section>
  );
}
