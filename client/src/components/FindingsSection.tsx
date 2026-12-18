import { AlertCircle, Check, HelpCircle, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import {
  MISSING_EVIDENCE_PLACEHOLDER,
  type Finding,
  type FindingStatus,
} from "../../../shared/schema.js";

interface FindingsSectionProps {
  findings: Finding[];
  selectedFindingId: string | null;
  onSelectFinding: (id: string) => void;
  onUpdateFinding: (id: string, patch: Partial<Finding>) => void;
  onAddUserFinding: (finding: Omit<Finding, "id" | "origin">) => void;
}

const GROUP_META: Record<
  FindingStatus,
  {
    title: string;
    subtitle: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  CONFIRMED: {
    title: "CONFIRMED",
    subtitle: "Explicitly stated with verbatim quote",
    badgeClass: "border-[#166534]/20 bg-[#F0FDF4] text-[#166534]",
    dotClass: "bg-[#166534]",
  },
  UNCLEAR: {
    title: "UNCLEAR",
    subtitle: "Vague, conflicting, or needs review",
    badgeClass: "border-[#B45309]/30 bg-[#FFFBEB] text-[#92400E]",
    dotClass: "bg-[#92400E]",
  },
  MISSING: {
    title: "MISSING",
    subtitle: "Unsettled — To be confirmed",
    badgeClass: "border-[#B91C1C]/20 bg-[#FEF2F2] text-[#B91C1C]",
    dotClass: "bg-[#B91C1C]",
  },
};

function StatusIcon({ status }: { status: FindingStatus }) {
  if (status === "CONFIRMED") {
    return <Check size={16} strokeWidth={1.5} aria-hidden="true" />;
  }
  if (status === "UNCLEAR") {
    return <AlertCircle size={16} strokeWidth={1.5} aria-hidden="true" />;
  }
  return <HelpCircle size={16} strokeWidth={1.5} aria-hidden="true" />;
}

export function FindingsSection({
  findings,
  selectedFindingId,
  onSelectFinding,
  onUpdateFinding,
  onAddUserFinding,
}: FindingsSectionProps) {
  const [filterStatus, setFilterStatus] = useState<"ALL" | FindingStatus>("ALL");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editExplanation, setEditExplanation] = useState("");
  const [editStatus, setEditStatus] = useState<FindingStatus>("UNCLEAR");

  const [showAddForm, setShowAddForm] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [newStatus, setNewStatus] = useState<FindingStatus>("UNCLEAR");
  const [newExplanation, setNewExplanation] = useState("");

  const startEdit = (finding: Finding) => {
    setEditingId(finding.id);
    setEditExplanation(finding.explanation);
    setEditStatus(finding.status);
  };

  const saveEdit = (finding: Finding) => {
    onUpdateFinding(finding.id, {
      status: editStatus,
      explanation: editExplanation.trim() || finding.explanation,
      quotes: editStatus === "MISSING" ? [] : finding.quotes,
      origin: "user",
    });
    setEditingId(null);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategory.trim() || !newExplanation.trim()) return;
    onAddUserFinding({
      category: newCategory.trim(),
      status: newStatus,
      quotes: [],
      explanation: newExplanation.trim(),
      flaggedForReview: true,
      reviewReason: "Added manually by user (not client-confirmed).",
    });
    setNewCategory("");
    setNewExplanation("");
    setNewStatus("UNCLEAR");
    setShowAddForm(false);
  };

  const statuses: FindingStatus[] = ["CONFIRMED", "UNCLEAR", "MISSING"];
  const visibleStatuses =
    filterStatus === "ALL" ? statuses : statuses.filter((s) => s === filterStatus);

  return (
    <section
      aria-labelledby="findings-heading"
      className="paper-panel overflow-hidden rounded-[16px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
        <div>
          <h2 id="findings-heading" className="text-[15px] font-medium text-[#1F1B16]">
            Evidence findings
          </h2>
          <p className="text-[13px] text-[#5E554A]">
            Select any item to highlight its quotes in the source panel
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
        >
          {showAddForm ? (
            <X size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
          ) : (
            <Plus size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
          )}
          <span>{showAddForm ? "Cancel" : "Add finding"}</span>
        </button>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#1F1B16]/[0.08] bg-[#FDFBF7] px-4 py-2.5">
        <button
          type="button"
          onClick={() => setFilterStatus("ALL")}
          aria-pressed={filterStatus === "ALL"}
          className={`inline-flex h-8 items-center rounded-[8px] px-3 font-mono text-[12px] transition-colors duration-150 ${
            filterStatus === "ALL"
              ? "bg-[#1F1B16] font-medium text-[#FDFBF7]"
              : "text-[#5E554A] hover:bg-[#EFE9DF]/70 hover:text-[#1F1B16]"
          }`}
        >
          All ({findings.length})
        </button>
        {statuses.map((status) => {
          const count = findings.filter((f) => f.status === status).length;
          const active = filterStatus === status;
          const meta = GROUP_META[status];
          return (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus(status)}
              aria-pressed={active}
              className={`inline-flex h-8 items-center gap-2 rounded-[8px] px-3 font-mono text-[12px] transition-colors duration-150 ${
                active
                  ? "bg-[#1F1B16] font-medium text-[#FDFBF7]"
                  : "text-[#5E554A] hover:bg-[#EFE9DF]/70 hover:text-[#1F1B16]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${meta.dotClass}`}
              />
              <span>
                {status} ({count})
              </span>
            </button>
          );
        })}
      </div>

      <div className="space-y-5 p-4">
        {showAddForm && (
          <form
            onSubmit={handleAddSubmit}
            className="user-edited-box space-y-3 rounded-[12px] p-4"
          >
            <span className="inline-block rounded-[6px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 py-0.5 font-mono text-[12px] text-[#5E554A]">
              User-added · not client-confirmed
            </span>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-finding-category"
                  className="mb-1 block text-[12px] font-medium text-[#5E554A]"
                >
                  Category
                </label>
                <input
                  id="new-finding-category"
                  type="text"
                  required
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Accessibility, hosting"
                  className="h-9 w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 text-[13px] text-[#1F1B16]"
                />
              </div>
              <div>
                <label
                  htmlFor="new-finding-status"
                  className="mb-1 block text-[12px] font-medium text-[#5E554A]"
                >
                  Status
                </label>
                <select
                  id="new-finding-status"
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as FindingStatus)}
                  className="h-9 w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 text-[13px] text-[#1F1B16]"
                >
                  <option value="UNCLEAR">UNCLEAR (needs clarification)</option>
                  <option value="MISSING">MISSING (to be confirmed)</option>
                </select>
              </div>
            </div>
            <div>
              <label
                htmlFor="new-finding-explanation"
                className="mb-1 block text-[12px] font-medium text-[#5E554A]"
              >
                Explanation
              </label>
              <textarea
                id="new-finding-explanation"
                required
                rows={2}
                value={newExplanation}
                onChange={(e) => setNewExplanation(e.target.value)}
                placeholder="Describe the requirement gap or note"
                className="w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-3 py-2 text-[13px] text-[#1F1B16]"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="btn-primary h-9 rounded-[8px] px-4 text-[13px] font-medium"
              >
                Add finding
              </button>
            </div>
          </form>
        )}

        {visibleStatuses.map((status) => {
          const groupFindings = findings.filter((f) => f.status === status);
          const meta = GROUP_META[status];

          return (
            <div key={status} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-0.5 font-mono text-[12px] font-medium ${meta.badgeClass}`}
                  >
                    <StatusIcon status={status} />
                    {meta.title}
                  </span>
                  <span className="text-[12px] text-[#5E554A]">{meta.subtitle}</span>
                </div>
                <span className="font-mono text-[12px] text-[#7B7266]">
                  {groupFindings.length}
                </span>
              </div>

              {groupFindings.length === 0 ? (
                <p className="rounded-[8px] border border-dashed border-[#1F1B16]/15 px-3 py-2.5 text-[13px] text-[#7B7266]">
                  No findings in {status}.
                </p>
              ) : (
                <ul className="space-y-2">
                  {groupFindings.map((finding) => {
                    const isSelected = selectedFindingId === finding.id;
                    const isEditing = editingId === finding.id;

                    return (
                      <li
                        key={finding.id}
                        className={`rounded-[12px] border transition-colors duration-150 ${
                          isSelected
                            ? "border-[#1D4ED8] bg-[#EFF6FF]/60"
                            : "border-[#1F1B16]/[0.09] bg-[#FDFBF7] hover:bg-[#EFE9DF]/40"
                        }`}
                      >
                        <div className="p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectFinding(finding.id)}
                              aria-pressed={isSelected}
                              className="flex flex-1 items-center gap-2 text-left"
                            >
                              <span className="keycap font-mono">
                                {finding.id.toUpperCase()}
                              </span>
                              <span className="text-[14px] font-medium text-[#1F1B16]">
                                {finding.category}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                isEditing ? setEditingId(null) : startEdit(finding)
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-[6px] px-2 text-[12px] text-[#5E554A] transition-colors duration-150 hover:bg-[#EFE9DF] hover:text-[#1F1B16]"
                            >
                              <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                              <span>{isEditing ? "Cancel" : "Edit"}</span>
                            </button>
                          </div>

                          {(finding.origin === "user" || finding.flaggedForReview) && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {finding.origin === "user" && (
                                <span className="rounded-[6px] border border-[#1F1B16]/15 bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                                  User-edited · not client-confirmed
                                </span>
                              )}
                              {finding.flaggedForReview && (
                                <span className="rounded-[6px] border border-[#B45309]/25 bg-[#FFFBEB] px-2 py-0.5 font-mono text-[12px] text-[#B45309]">
                                  Needs review
                                </span>
                              )}
                            </div>
                          )}

                          {finding.reviewReason && (
                            <p className="mt-1.5 text-[12px] text-[#B45309]">
                              {finding.reviewReason}
                            </p>
                          )}

                          {isEditing ? (
                            <div className="mt-3 space-y-2 border-t border-[#1F1B16]/[0.08] pt-3">
                              <select
                                aria-label="Finding status"
                                value={editStatus}
                                onChange={(e) =>
                                  setEditStatus(e.target.value as FindingStatus)
                                }
                                className="h-9 w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 text-[13px]"
                              >
                                <option value="CONFIRMED">CONFIRMED</option>
                                <option value="UNCLEAR">UNCLEAR</option>
                                <option value="MISSING">MISSING</option>
                              </select>
                              <textarea
                                aria-label="Finding explanation"
                                rows={2}
                                value={editExplanation}
                                onChange={(e) => setEditExplanation(e.target.value)}
                                className="w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#FDFBF7] px-2.5 py-2 text-[13px]"
                              />
                              <button
                                type="button"
                                onClick={() => saveEdit(finding)}
                                className="btn-primary h-8 rounded-[8px] px-3.5 text-[12px] font-medium"
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <>
                              <p className="mt-1.5 text-[13px] leading-relaxed text-[#5E554A]">
                                {finding.explanation}
                              </p>

                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                {finding.status === "MISSING" ? (
                                  <span className="rounded-[6px] border border-[#1F1B16]/10 bg-[#EFE9DF]/70 px-2.5 py-0.5 font-mono text-[12px] text-[#5E554A]">
                                    {MISSING_EVIDENCE_PLACEHOLDER}
                                  </span>
                                ) : finding.quotes.length > 0 ? (
                                  finding.quotes.map((quote, qIdx) => (
                                    <button
                                      key={qIdx}
                                      type="button"
                                      onClick={() => onSelectFinding(finding.id)}
                                      className="rounded-[6px] border border-[#166534]/20 bg-[#F0FDF4] px-2.5 py-0.5 text-left font-mono text-[12px] text-[#166534] transition-colors duration-150 hover:bg-[#DCFCE7]"
                                    >
                                      &ldquo;{quote}&rdquo;
                                    </button>
                                  ))
                                ) : (
                                  <span className="rounded-[6px] border border-[#B45309]/25 bg-[#FFFBEB] px-2.5 py-0.5 font-mono text-[12px] text-[#B45309]">
                                    No verified quote
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
