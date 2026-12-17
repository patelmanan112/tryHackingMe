import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { ManualVerificationItem } from "../../../../shared/schema.js";
import type { EditableBriefState } from "../../utils/formatCopy.js";

export interface BriefPlanTabProps {
  manualVerifications: ManualVerificationItem[];
  milestones: EditableBriefState["milestones"];
  exclusions: EditableBriefState["exclusions"];
  onSelectFinding: (findingId: string) => void;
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

export function BriefPlanTab({
  manualVerifications,
  milestones,
  exclusions,
  onSelectFinding,
  onToggleManualVerification,
  onUpdateManualVerification,
  onAddManualVerification,
  onAddMilestone,
  onRemoveMilestone,
  onAddExclusion,
  onRemoveExclusion,
}: BriefPlanTabProps) {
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

  return (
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
                onChange={(e) => setNewManualKind(e.target.value as "verify" | "action")}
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
          {manualVerifications.map((mv) => {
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

        {milestones.length > 0 && (
          <ul className="space-y-2">
            {milestones.map((m) => (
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

        {exclusions.length > 0 && (
          <ul className="space-y-2">
            {exclusions.map((ex) => (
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
  );
}
