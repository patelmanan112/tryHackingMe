import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import type { ChecklistItem } from "../../../../shared/schema.js";

export interface BriefChecklistTabProps {
  checklist: ChecklistItem[];
  onToggleChecklistItem: (id: string) => void;
  onUpdateChecklistTitle: (id: string, title: string) => void;
  onAddChecklistItem: (title: string) => void;
  onSelectFinding: (findingId: string) => void;
}

export function BriefChecklistTab({
  checklist,
  onToggleChecklistItem,
  onUpdateChecklistTitle,
  onAddChecklistItem,
  onSelectFinding,
}: BriefChecklistTabProps) {
  const [newChecklistTitle, setNewChecklistTitle] = useState("");
  const [editingChecklistId, setEditingChecklistId] = useState<string | null>(null);
  const [editingChecklistText, setEditingChecklistText] = useState("");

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

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] text-[#5E554A]">
          Only client-confirmed findings enter the base checklist.
        </p>
        <span className="rounded-[6px] border border-[#166534]/20 bg-[#F0FDF4] px-2.5 py-0.5 font-mono text-[12px] text-[#166534]">
          Confirmed IDs only
        </span>
      </div>

      {checklist.length === 0 ? (
        <p className="rounded-[8px] border border-dashed border-[#1F1B16]/15 p-4 text-center text-[13px] text-[#7B7266]">
          No confirmed deliverables yet.
        </p>
      ) : (
        <ul className="space-y-2">
          {checklist.map((item) => {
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
                            onChange={(e) => setEditingChecklistText(e.target.value)}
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
  );
}
