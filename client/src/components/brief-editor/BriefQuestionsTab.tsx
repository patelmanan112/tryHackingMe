import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  X,
} from "lucide-react";
import { useState } from "react";
import type {
  BlockerLevel,
  RankedQuestion,
  UpcomingQuestion,
} from "../../../../shared/schema.js";
import type { EditableBriefState } from "../../utils/formatCopy.js";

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

export interface BriefQuestionsTabProps {
  questions: RankedQuestion[];
  upcomingQuestions: UpcomingQuestion[];
  answeredQuestions?: EditableBriefState["answeredQuestions"];
  trackedQuestions: Record<string, boolean>;
  onToggleTracked: (questionId: string) => void;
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
}

export function BriefQuestionsTab({
  questions,
  upcomingQuestions,
  answeredQuestions,
  trackedQuestions,
  onToggleTracked,
  onSelectFinding,
  onUpdateQuestion,
  onAddQuestion,
  onMoveQuestion,
  onUpdateUpcomingQuestion,
  onAddUpcomingQuestion,
}: BriefQuestionsTabProps) {
  const [showAllQuestions, setShowAllQuestions] = useState(false);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [showAddQuestionForm, setShowAddQuestionForm] = useState(false);
  const [showAddUpcomingForm, setShowAddUpcomingForm] = useState(false);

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

  const visibleQuestions = showAllQuestions ? questions : questions.slice(0, 3);
  const hiddenCount = Math.max(0, questions.length - 3);

  return (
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
              onChange={(e) => setNewQuestionBlocker(e.target.value as BlockerLevel)}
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

      {questions.length === 0 ? (
        <p className="rounded-[8px] border border-dashed border-[#1F1B16]/15 p-4 text-center text-[13px] text-[#7B7266]">
          {(answeredQuestions?.length ?? 0) > 0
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
                    onChange={() => onToggleTracked(q.id)}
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
                          disabled={index === questions.length - 1}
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

      {(answeredQuestions?.length ?? 0) > 0 && (
        <div className="space-y-2.5 rounded-[12px] border border-[#166534]/20 bg-[#F0FDF4]/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-medium text-[#166534]">
              Client answers &amp; message ({answeredQuestions!.length})
            </h3>
            <span className="font-mono text-[11px] text-[#166534]">
              Added from client reply
            </span>
          </div>
          <ul className="space-y-2">
            {answeredQuestions!.map((ans) => (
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
            <span>Upcoming questions ({upcomingQuestions.length})</span>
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

            {upcomingQuestions.map((uq) => {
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
  );
}
