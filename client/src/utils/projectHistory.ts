import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import type { AnalyzedBrief, SourceType } from "../../../shared/schema.js";
import type { ClientFeedbackEntry, ScopeDiffEntry } from "./clarificationLink.js";
import type { EditableBriefState } from "./formatCopy.js";

export interface ProjectMessage {
  id: string;
  label: string;
  sourceType: SourceType;
  text: string;
  timestamp: string;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
}

export interface ProjectHistoryEntry {
  id: string;
  createdAt: string;
  updatedAt: string;
  submittedText: string;
  messages: ProjectMessage[];
  warnings: string[];
  provider: ProviderPublicInfo;
  brief: EditableBriefState;
  scopeDiffs?: ScopeDiffEntry[];
  appliedReplyIds?: string[];
  clientFeedbacks?: ClientFeedbackEntry[];
}

export function composeProjectThreadText(
  messages: Array<Pick<ProjectMessage, "label" | "text">>
): string {
  if (messages.length === 0) return "";
  if (messages.length === 1) {
    return messages[0]!.text;
  }
  return messages
    .map((m) => `[${m.label}]\n${m.text}`)
    .join("\n\n");
}

export function briefStateFromAnalysis(
  validated: AnalyzedBrief
): EditableBriefState {
  return {
    projectTitle: validated.projectTitle,
    titleEditedByUser: false,
    summary: validated.summary,
    summaryEditedByUser: false,
    sourceType: validated.sourceType,
    findings: validated.findings,
    checklist: validated.checklist,
    questions: validated.questions,
    upcomingQuestions: validated.upcomingQuestions,
    manualVerifications: validated.manualVerifications,
    contradictions: validated.contradictions ?? [],
    milestones: [],
    exclusions: [],
  };
}

export function countStatuses(brief: EditableBriefState) {
  return {
    confirmedCount: brief.findings.filter((f) => f.status === "CONFIRMED").length,
    unclearCount: brief.findings.filter((f) => f.status === "UNCLEAR").length,
    missingCount: brief.findings.filter((f) => f.status === "MISSING").length,
  };
}

export function createProjectHistoryEntry(params: {
  id: string;
  submittedText: string;
  rawMessageText: string;
  validated: AnalyzedBrief;
  nowIso?: string;
}): ProjectHistoryEntry {
  const now = params.nowIso ?? new Date().toISOString();
  const brief = briefStateFromAnalysis(params.validated);
  const counts = countStatuses(brief);

  return {
    id: params.id,
    createdAt: now,
    updatedAt: now,
    submittedText: params.submittedText,
    messages: [
      {
        id: "msg_1",
        label: "Initial Request",
        sourceType: params.validated.sourceType,
        text: params.rawMessageText,
        timestamp: now,
        ...counts,
      },
    ],
    warnings: params.validated.warnings,
    provider: params.validated.provider,
    brief,
  };
}

export function appendFollowUpToEntry(params: {
  entry: ProjectHistoryEntry;
  newMessageText: string;
  newMessageSourceType: SourceType;
  combinedSubmittedText: string;
  validated: AnalyzedBrief;
  nowIso?: string;
}): ProjectHistoryEntry {
  const now = params.nowIso ?? new Date().toISOString();
  const nextBrief = briefStateFromAnalysis(params.validated);
  // Preserve user-authored planning items (milestones, exclusions, custom checklist/manual items) across follow-up updates
  nextBrief.milestones = params.entry.brief.milestones;
  nextBrief.exclusions = params.entry.brief.exclusions;
  const userChecklist = params.entry.brief.checklist.filter(
    (c) => c.origin === "user"
  );
  const userManual = params.entry.brief.manualVerifications.filter(
    (m) => m.origin === "user"
  );
  const userUpcoming = params.entry.brief.upcomingQuestions.filter(
    (u) => u.origin === "user"
  );
  nextBrief.checklist = [...nextBrief.checklist, ...userChecklist];
  nextBrief.manualVerifications = [...nextBrief.manualVerifications, ...userManual];
  nextBrief.upcomingQuestions = [...nextBrief.upcomingQuestions, ...userUpcoming];

  if (params.entry.brief.titleEditedByUser) {
    nextBrief.projectTitle = params.entry.brief.projectTitle;
    nextBrief.titleEditedByUser = true;
  }

  const counts = countStatuses(nextBrief);
  const followUpIndex = params.entry.messages.length;

  return {
    ...params.entry,
    updatedAt: now,
    submittedText: params.combinedSubmittedText,
    warnings: params.validated.warnings,
    provider: params.validated.provider,
    brief: nextBrief,
    scopeDiffs: params.entry.scopeDiffs,
    messages: [
      ...params.entry.messages,
      {
        id: `msg_${followUpIndex + 1}`,
        label: `Follow-up #${followUpIndex}`,
        sourceType: params.newMessageSourceType,
        text: params.newMessageText,
        timestamp: now,
        ...counts,
      },
    ],
  };
}
