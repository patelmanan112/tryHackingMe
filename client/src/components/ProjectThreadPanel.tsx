import { ChevronDown, ChevronRight, MessageSquarePlus, X } from "lucide-react";
import { useState } from "react";
import type { ProjectMessage } from "../utils/projectHistory.js";

interface ProjectThreadPanelProps {
  messages: ProjectMessage[];
  isLoading: boolean;
  onAddFollowUpMessage: (text: string) => Promise<void>;
}

function formatStamp(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function ProjectThreadPanel({
  messages,
  isLoading,
  onAddFollowUpMessage,
}: ProjectThreadPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [showFollowUp, setShowFollowUp] = useState(false);
  const [followUpText, setFollowUpText] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!followUpText.trim()) {
      setLocalError("Paste the client's follow-up reply before updating.");
      return;
    }
    await onAddFollowUpMessage(followUpText.trim());
    setFollowUpText("");
    setShowFollowUp(false);
    setIsExpanded(true);
  };

  return (
    <section
      aria-labelledby="project-thread-heading"
      className="paper-panel overflow-hidden rounded-[16px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#EFE9DF]/60 px-4 py-3">
        <button
          type="button"
          onClick={() => setIsExpanded((p) => !p)}
          aria-expanded={isExpanded}
          className="flex items-center gap-2 text-left text-[#1F1B16]"
        >
          {isExpanded ? (
            <ChevronDown size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
          ) : (
            <ChevronRight size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
          )}
          <h2 id="project-thread-heading" className="text-[14px] font-medium">
            Project thread ({messages.length} message{messages.length === 1 ? "" : "s"})
          </h2>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowFollowUp((p) => !p);
            setLocalError(null);
          }}
          className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
        >
          {showFollowUp ? (
            <X size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
          ) : (
            <MessageSquarePlus size={16} strokeWidth={1.5} className="text-[#5E554A]" aria-hidden="true" />
          )}
          <span>{showFollowUp ? "Cancel" : "Add client reply"}</span>
        </button>
      </div>

      {showFollowUp && (
        <form
          onSubmit={handleSubmit}
          className="border-t border-[#1F1B16]/[0.08] bg-[#FDFBF7] p-4"
        >
          <label
            htmlFor="followup-message-input"
            className="mb-1 block text-[13px] font-medium text-[#1F1B16]"
          >
            Append client follow-up message
          </label>
          <p className="mb-2.5 text-[13px] text-[#5E554A]">
            Updates findings, checklist, and remaining questions across the thread
          </p>
          <textarea
            id="followup-message-input"
            rows={3}
            value={followUpText}
            onChange={(e) => setFollowUpText(e.target.value)}
            placeholder='Launch date is March 15. Pages: Home, Gallery, Contact. We will supply photos.'
            className="w-full rounded-[8px] border border-[#1F1B16]/15 bg-[#F7F4EE] p-3 font-mono text-[13px] text-[#1F1B16] focus:border-[#1D4ED8] focus:bg-[#FDFBF7] focus:outline-none"
          />
          {localError && (
            <p className="mt-1.5 text-[12px] text-[#B91C1C]">{localError}</p>
          )}
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={isLoading}
              className="btn-primary h-9 rounded-[8px] px-4 text-[13px] font-medium disabled:opacity-50"
            >
              {isLoading ? "Updating" : "Update project brief"}
            </button>
          </div>
        </form>
      )}

      {isExpanded && (
        <ol className="divide-y divide-[#1F1B16]/[0.08] border-t border-[#1F1B16]/[0.08] bg-[#FDFBF7]">
          {messages.map((msg, idx) => (
            <li key={msg.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="font-mono text-[12px] text-[#7B7266]">
                    #{idx + 1}
                  </span>
                  <span className="font-medium text-[#1F1B16]">{msg.label}</span>
                  <span className="rounded-[6px] bg-[#EFE9DF] px-2 py-0.5 font-mono text-[12px] text-[#5E554A]">
                    {msg.sourceType === "audio" ? "Audio" : "Text"}
                  </span>
                  <span className="font-mono text-[12px] text-[#7B7266]">
                    {formatStamp(msg.timestamp)}
                  </span>
                </div>

                <div className="flex gap-2 font-mono text-[12px]">
                  <span className="text-[#166534]">{msg.confirmedCount}C</span>
                  <span className="text-[#B45309]">{msg.unclearCount}U</span>
                  <span className="text-[#B91C1C]">{msg.missingCount}M</span>
                </div>
              </div>
              <p className="mt-1 line-clamp-2 font-mono text-[12px] text-[#5E554A]">
                {msg.displayText ?? msg.text}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
