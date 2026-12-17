import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { Finding } from "../../../shared/schema.js";
import { FindingsSection } from "../components/FindingsSection.js";
import { HighlightableRequest } from "../components/HighlightableRequest.js";
import { ScopeClarityMeter } from "../components/ScopeClarityMeter.js";
import { useBriefSession } from "../context/BriefSessionContext.js";

export function EvidencePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFinding = searchParams.get("finding");

  const {
    history,
    provider,
    setActiveProjectId,
    updateProjectBrief,
  } = useBriefSession();

  const entry = useMemo(
    () => history.find((item) => item.id === projectId) ?? null,
    [history, projectId]
  );

  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(
    () => requestedFinding ?? entry?.brief.findings[0]?.id ?? null
  );

  useEffect(() => {
    if (!entry) return;
    setActiveProjectId(entry.id);
    if (
      requestedFinding &&
      entry.brief.findings.some((f) => f.id === requestedFinding)
    ) {
      setSelectedFindingId(requestedFinding);
      return;
    }
    setSelectedFindingId((prev) =>
      entry.brief.findings.some((f) => f.id === prev)
        ? prev
        : entry.brief.findings[0]?.id ?? null
    );
  }, [entry, requestedFinding, setActiveProjectId]);

  if (!entry) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="paper-panel rounded-[16px] p-6 text-center">
          <h1 className="text-[20px] font-medium text-[#1F1B16]">
            Project not found in this session
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-[#5E554A]">
            Start a new request or sign in to view saved evidence audits.
          </p>
          <Link
            to="/"
            className="btn-primary mt-5 inline-flex h-10 items-center rounded-[8px] px-5 text-[14px] font-medium"
          >
            Back to Intake
          </Link>
        </div>
      </div>
    );
  }

  const { brief, submittedText } = entry;
  const selectedFinding =
    brief.findings.find((f) => f.id === selectedFindingId) ?? null;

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

  const selectFinding = (id: string) => {
    setSelectedFindingId(id);
    if (requestedFinding) {
      const next = new URLSearchParams(searchParams);
      next.delete("finding");
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/project/${entry.id}`}
          className="btn-secondary inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3.5 text-[13px] font-medium"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          <span>Back to brief &amp; questions</span>
        </Link>
        <p className="font-mono text-[12px] text-[#5E554A]">
          Evidence Audit · {brief.projectTitle}
        </p>
      </div>

      <ScopeClarityMeter
        findings={brief.findings}
        provider={entry.provider ?? provider}
        questionCount={brief.questions.length}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="lg:sticky lg:top-20">
          <HighlightableRequest
            originalText={submittedText}
            sourceType={brief.sourceType}
            selectedFinding={selectedFinding}
            onClearSelection={() => setSelectedFindingId(null)}
          />
        </div>

        <FindingsSection
          findings={brief.findings}
          selectedFindingId={selectedFindingId}
          onSelectFinding={selectFinding}
          onUpdateFinding={handleUpdateFinding}
          onAddUserFinding={handleAddUserFinding}
        />
      </div>
    </div>
  );
}
