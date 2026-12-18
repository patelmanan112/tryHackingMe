import { ArrowRight, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useBriefSession } from "../context/BriefSessionContext.js";
import { countStatuses } from "../utils/projectHistory.js";

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function HistoryClearAllControl({
  projectCount,
  initialConfirming = false,
  onConfirmClear,
}: {
  projectCount: number;
  initialConfirming?: boolean;
  onConfirmClear: () => void;
}) {
  const [confirmingClearAll, setConfirmingClearAll] = useState(initialConfirming);

  if (projectCount === 0) return null;

  if (!confirmingClearAll) {
    return (
      <button
        type="button"
        onClick={() => setConfirmingClearAll(true)}
        className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3.5 text-[13px] font-medium text-[#B91C1C]"
      >
        <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
        <span>Clear all</span>
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-labelledby="clear-history-confirm-title"
      className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[#B91C1C]/25 bg-[#FEF2F2] px-3 py-1.5 text-[12px]"
    >
      <span id="clear-history-confirm-title" className="font-medium text-[#B91C1C]">
        Clear all {projectCount} project{projectCount === 1 ? "" : "s"}?
      </span>
      <button
        type="button"
        onClick={() => setConfirmingClearAll(false)}
        className="btn-secondary h-7 rounded-[6px] px-2.5 text-[12px] font-medium"
      >
        Cancel
      </button>
      <button
        type="button"
        onClick={() => {
          onConfirmClear();
          setConfirmingClearAll(false);
        }}
        className="inline-flex h-7 items-center rounded-[6px] bg-[#B91C1C] px-3 text-[12px] font-medium text-white hover:bg-[#991B1B]"
      >
        Confirm clear all
      </button>
    </div>
  );
}

export function HistoryPage() {
  const { history, currentUser, activeProjectId, deleteProject, clearHistory } =
    useBriefSession();
  const [searchQuery, setSearchQuery] = useState("");

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (entry) =>
        entry.brief.projectTitle.toLowerCase().includes(q) ||
        entry.submittedText.toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#1F1B16] sm:text-[32px]">
            Project history
          </h1>
          <p className="mt-1 text-[14px] text-[#5E554A]">
            {currentUser ? (
              <>
                Saved under your unique User ID:{" "}
                <span className="rounded-[5px] border border-[#166534]/20 bg-[#F0FDF4] px-1.5 py-0.5 font-mono text-[12px] font-medium text-[#166534]">
                  {currentUser.id}
                </span>{" "}
                ({currentUser.email})
              </>
            ) : (
              "Not logged in — your data is NOT stored and will clear on refresh. Log in or register to save projects under your unique User ID."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/"
            className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-medium"
          >
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>New request</span>
          </Link>
          <HistoryClearAllControl
            projectCount={history.length}
            onConfirmClear={clearHistory}
          />
        </div>
      </div>

      {history.length > 0 && (
        <div className="relative">
          <label htmlFor="history-search" className="sr-only">
            Search projects
          </label>
          <Search
            size={16}
            strokeWidth={1.5}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7B7266]"
            aria-hidden="true"
          />
          <input
            id="history-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects"
            className="h-10 w-full rounded-[8px] border border-[#1F1B16]/12 bg-[#FDFBF7] pl-10 pr-4 text-[14px] text-[#1F1B16] placeholder:text-[#7B7266] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="paper-panel rounded-[16px] p-8 text-center">
          <p className="text-[16px] font-medium text-[#1F1B16]">
            {history.length === 0
              ? "No projects analyzed in this session"
              : "No projects match your search"}
          </p>
          <p className="mt-1.5 text-[14px] text-[#5E554A]">
            Analyze a pasted request or call recording to track findings,
            checklist items, and questions here.
          </p>
          {history.length === 0 && (
            <Link
              to="/"
              className="btn-primary mt-4 inline-flex h-10 items-center rounded-[8px] px-5 text-[14px] font-medium"
            >
              Analyze first request
            </Link>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((entry) => {
            const isActive = entry.id === activeProjectId;
            const counts = countStatuses(entry.brief);
            const totalChecklist = entry.brief.checklist.length;
            const doneChecklist = entry.brief.checklist.filter(
              (c) => c.completed
            ).length;
            const snippet =
              entry.messages[0]?.text.slice(0, 160) ??
              entry.submittedText.slice(0, 160);

            return (
              <li
                key={entry.id}
                className={`paper-card rounded-[12px] p-5 transition-colors duration-150 ${
                  isActive ? "border-[#1D4ED8]" : ""
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[12px]">
                      {isActive && (
                        <span className="rounded-[6px] bg-[#1F1B16] px-2 py-0.5 text-[#FDFBF7]">
                          Active
                        </span>
                      )}
                      <span className="rounded-[6px] bg-[#EFE9DF] px-2 py-0.5 text-[#5E554A]">
                        {entry.brief.sourceType === "audio" ? "Call audio" : "Text"}
                      </span>
                      <span className="text-[#7B7266]">
                        {entry.messages.length} message
                        {entry.messages.length === 1 ? "" : "s"} · Updated{" "}
                        {formatTime(entry.updatedAt)}
                      </span>
                    </div>

                    <h2 className="mt-2 text-[18px] font-medium text-[#1F1B16]">
                      {entry.brief.projectTitle}
                    </h2>
                    <p className="mt-1 line-clamp-2 font-mono text-[13px] leading-relaxed text-[#5E554A]">
                      &ldquo;{snippet}
                      {snippet.length >= 160 ? "..." : ""}&rdquo;
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/project/${entry.id}`}
                      className="btn-primary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-4 text-[13px] font-medium"
                    >
                      <span>Open brief</span>
                      <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => deleteProject(entry.id)}
                      className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-medium text-[#5E554A] hover:text-[#B91C1C]"
                    >
                      <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#1F1B16]/[0.08] pt-3 font-mono text-[12px]">
                  <span className="font-medium text-[#166534]">
                    {counts.confirmedCount} Confirmed
                  </span>
                  <span className="font-medium text-[#B45309]">
                    {counts.unclearCount} Unclear
                  </span>
                  <span className="font-medium text-[#B91C1C]">
                    {counts.missingCount} Missing
                  </span>
                  <span className="text-[#7B7266]">
                    · {entry.brief.questions.length} question
                    {entry.brief.questions.length === 1 ? "" : "s"} · {doneChecklist}/
                    {totalChecklist} deliverables checked
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
