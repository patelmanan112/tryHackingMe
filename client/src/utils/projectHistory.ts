import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import {
  BLOCKER_WEIGHT,
  type AnalyzedBrief,
  type ChecklistItem,
  type Finding,
  type ManualVerificationItem,
  type RankedQuestion,
  type SourceType,
} from "../../../shared/schema.js";
import type {
  ClientFeedbackEntry,
  PendingAnswerReviewItem,
  ScopeDiffEntry,
} from "./clarificationLink.js";
import type { EditableBriefState } from "./formatCopy.js";

export interface ProjectMessage {
  id: string;
  label: string;
  sourceType: SourceType;
  /** Client's own words only — sent to analyzer and quote verification. */
  text: string;
  /** Optional enriched text (e.g. Q:/A: context) for UI thread display only. */
  displayText?: string;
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

function stripQuestionLinesForAnalysis(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !/^Q:\s/i.test(line.trim()))
    .join("\n")
    .trim();
}

function stripPendingAndExcludedLines(
  text: string,
  blockedTexts: Set<string>
): string {
  const withoutQuestions = stripQuestionLinesForAnalysis(text);
  if (blockedTexts.size === 0) return withoutQuestions;

  return withoutQuestions
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return false;
      const body = trimmed
        .replace(/^(?:A\d*\s*:\s*|Additional notes\s*:\s*)/i, "")
        .trim();
      if (blockedTexts.has(normalizeKey(body))) return false;
      if (blockedTexts.has(normalizeKey(trimmed))) return false;
      return true;
    })
    .join("\n")
    .trim();
}

export function composeProjectThreadText(
  messages: Array<Pick<ProjectMessage, "label" | "text">>,
  pendingAnswerReviews?: PendingAnswerReviewItem[]
): string {
  const blockedKeys = new Set<string>();
  for (const rev of pendingAnswerReviews ?? []) {
    if (rev.status === "pending" || (rev.status === "decided" && rev.decision === "exclude")) {
      blockedKeys.add(normalizeKey(rev.clientAnswer));
      if (rev.clientMessage?.trim()) {
        blockedKeys.add(normalizeKey(rev.clientMessage));
      }
    }
  }

  const sanitized = messages
    .filter((m) => !/^client clarification\s*\(pending/i.test(m.label.trim()))
    .map((m) => ({
      label: m.label,
      text: stripPendingAndExcludedLines(m.text, blockedKeys),
    }))
    .filter((m) => m.text.length > 0);

  const reviewedLines: string[] = [];
  const seenNoteKeys = new Set<string>();
  for (const rev of pendingAnswerReviews ?? []) {
    if (rev.status !== "decided") continue;
    if (rev.decision !== "confirm" && rev.decision !== "keep_open") continue;

    const lineText =
      rev.decision === "confirm"
        ? (rev.confirmedWording?.trim() || rev.clientAnswer.trim())
        : rev.clientAnswer.trim();
    if (lineText) {
      reviewedLines.push(`A: ${lineText}`);
    }
    if (rev.clientMessage?.trim()) {
      const noteKey = normalizeKey(rev.clientMessage);
      if (!seenNoteKeys.has(noteKey)) {
        seenNoteKeys.add(noteKey);
        reviewedLines.push(`Additional notes: ${rev.clientMessage.trim()}`);
      }
    }
  }

  if (reviewedLines.length > 0) {
    sanitized.push({
      label: "Reviewed Client Clarifications",
      text: reviewedLines.join("\n"),
    });
  }

  if (sanitized.length === 0) return "";
  if (sanitized.length === 1) {
    return sanitized[0]!.text;
  }
  return sanitized.map((m) => `[${m.label}]\n${m.text}`).join("\n\n");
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

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function makeUniqueId(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 1;
  while (used.has(candidate)) {
    suffix += 1;
    candidate = `${base}_${suffix}`;
  }
  used.add(candidate);
  return candidate;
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
  const prevBrief = params.entry.brief;
  const nextBrief = briefStateFromAnalysis(params.validated);

  // 1. Preserve sourceType if thread originated from audio, plus user-edited title, summary, milestones, exclusions, and answeredQuestions
  if (
    prevBrief.sourceType === "audio" ||
    params.entry.messages.some((m) => m.sourceType === "audio")
  ) {
    nextBrief.sourceType = "audio";
  }
  if (prevBrief.titleEditedByUser) {
    nextBrief.projectTitle = prevBrief.projectTitle;
    nextBrief.titleEditedByUser = true;
  }
  if (prevBrief.summaryEditedByUser) {
    nextBrief.summary = prevBrief.summary;
    nextBrief.summaryEditedByUser = true;
  }
  nextBrief.milestones = prevBrief.milestones;
  nextBrief.exclusions = prevBrief.exclusions;
  nextBrief.answeredQuestions = prevBrief.answeredQuestions;
  nextBrief.lockedScope = prevBrief.lockedScope;
  nextBrief.changeRequests = prevBrief.changeRequests;

  // 2. Preserve client-confirmed (user-origin) findings across re-analysis without relying on IDs
  const promotedFindingIds = new Set<string>();
  const oldToNewFindingId = new Map<string, string>();
  const usedFindingIds = new Set(nextBrief.findings.map((f) => f.id));

  const clientConfirmedPrev = prevBrief.findings.filter(
    (f) => f.origin === "user" && f.status === "CONFIRMED"
  );
  for (const prevF of clientConfirmedPrev) {
    const prevCat = normalizeKey(prevF.category);
    const matchIdx = nextBrief.findings.findIndex(
      (nf) =>
        normalizeKey(nf.category) === prevCat &&
        nf.status !== "CONFIRMED" &&
        !promotedFindingIds.has(nf.id)
    );

    if (matchIdx >= 0) {
      const existing = nextBrief.findings[matchIdx]!;
      const mergedQuotes = Array.from(
        new Set([...existing.quotes, ...prevF.quotes])
      );
      nextBrief.findings[matchIdx] = {
        ...existing,
        status: "CONFIRMED",
        quotes: mergedQuotes,
        explanation: prevF.explanation,
        question: undefined,
        flaggedForReview: false,
        reviewReason: prevF.reviewReason,
        origin: "user",
      };
      promotedFindingIds.add(existing.id);
      oldToNewFindingId.set(prevF.id, existing.id);
    } else {
      // Check if an extracted CONFIRMED finding already carries matching quotes/category
      const alreadyConfirmed = nextBrief.findings.find(
        (nf) =>
          nf.status === "CONFIRMED" &&
          (normalizeKey(nf.category) === prevCat ||
            prevF.quotes.some((q) => nf.quotes.includes(q)))
      );
      if (alreadyConfirmed) {
        oldToNewFindingId.set(prevF.id, alreadyConfirmed.id);
      } else {
        const preservedId = makeUniqueId(prevF.id, usedFindingIds);
        const cloned: Finding = { ...prevF, id: preservedId };
        nextBrief.findings.push(cloned);
        promotedFindingIds.add(preservedId);
        oldToNewFindingId.set(prevF.id, preservedId);
      }
    }
  }

  // 3. Preserve completed state (by normalized title, not ID) & custom user checklist/manual items
  const completedChecklistTitles = new Set(
    prevBrief.checklist
      .filter((c) => c.completed)
      .map((c) => normalizeKey(c.title))
  );
  nextBrief.checklist = nextBrief.checklist.map((item) => ({
    ...item,
    completed: item.completed || completedChecklistTitles.has(normalizeKey(item.title)),
  }));
  const seenChecklistTitles = new Set(
    nextBrief.checklist.map((c) => normalizeKey(c.title))
  );
  const usedChecklistIds = new Set(nextBrief.checklist.map((c) => c.id));
  for (const userItem of prevBrief.checklist.filter((c) => c.origin === "user")) {
    const key = normalizeKey(userItem.title);
    if (seenChecklistTitles.has(key)) continue;
    seenChecklistTitles.add(key);
    const remappedIds = userItem.findingIds.map(
      (fid) => oldToNewFindingId.get(fid) ?? fid
    );
    const preservedChecklist: ChecklistItem = {
      ...userItem,
      id: makeUniqueId(userItem.id, usedChecklistIds),
      findingIds: remappedIds,
    };
    nextBrief.checklist.push(preservedChecklist);
  }

  const completedManualTitles = new Set(
    prevBrief.manualVerifications
      .filter((m) => m.completed)
      .map((m) => normalizeKey(m.title))
  );
  nextBrief.manualVerifications = nextBrief.manualVerifications.map((item) => ({
    ...item,
    completed: item.completed || completedManualTitles.has(normalizeKey(item.title)),
  }));
  const seenManualTitles = new Set(
    nextBrief.manualVerifications.map((m) => normalizeKey(m.title))
  );
  for (const userManual of prevBrief.manualVerifications.filter((m) => m.origin === "user")) {
    const key = normalizeKey(userManual.title);
    if (seenManualTitles.has(key)) continue;
    seenManualTitles.add(key);
    const remappedManual: ManualVerificationItem = {
      ...userManual,
      relatedFindingId: userManual.relatedFindingId
        ? (oldToNewFindingId.get(userManual.relatedFindingId) ?? userManual.relatedFindingId)
        : undefined,
    };
    nextBrief.manualVerifications.push(remappedManual);
  }

  const userUpcoming = prevBrief.upcomingQuestions.filter((u) => u.origin === "user");
  nextBrief.upcomingQuestions = [...nextBrief.upcomingQuestions, ...userUpcoming];

  // 4. Preserve pending & decided clarification review items (remapping shifted finding IDs via findingId or question text)
  const prevReviews = prevBrief.pendingAnswerReviews ?? [];
  const nextQuestionsByKey = new Map(
    nextBrief.questions.map((q) => [normalizeKey(q.question), q])
  );
  const nextFindingsByQuestionKey = new Map(
    nextBrief.findings
      .filter((f) => Boolean(f.question))
      .map((f) => [normalizeKey(f.question!), f])
  );

  nextBrief.pendingAnswerReviews = prevReviews.map((rev): PendingAnswerReviewItem => {
    const mappedById = rev.findingId ? oldToNewFindingId.get(rev.findingId) : undefined;
    if (mappedById) {
      const f = nextBrief.findings.find((item) => item.id === mappedById);
      return {
        ...rev,
        findingId: mappedById,
        findingCategory: f?.category ?? rev.findingCategory,
      };
    }

    const qKey = normalizeKey(rev.question);
    const stillHasSameId =
      rev.findingId && nextBrief.findings.some((f) => f.id === rev.findingId);
    if (stillHasSameId) {
      const f = nextBrief.findings.find((item) => item.id === rev.findingId);
      return {
        ...rev,
        findingCategory: f?.category ?? rev.findingCategory,
      };
    }

    const matchedNextQ = nextQuestionsByKey.get(qKey);
    const matchedNextF = nextFindingsByQuestionKey.get(qKey);
    const fallbackByCategory =
      !matchedNextQ && !matchedNextF && rev.findingCategory
        ? nextBrief.findings.find(
            (f) => normalizeKey(f.category) === normalizeKey(rev.findingCategory!)
          )
        : undefined;

    const remappedFindingId =
      matchedNextQ?.findingId ??
      matchedNextF?.id ??
      fallbackByCategory?.id ??
      rev.findingId;

    return {
      ...rev,
      findingId: remappedFindingId,
      findingCategory:
        matchedNextF?.category ?? fallbackByCategory?.category ?? rev.findingCategory,
    };
  });

  // 5. Preserve user-edited/user-added open questions & drop ONLY questions explicitly resolved by human Confirm/Exclude
  const pendingQuestionKeys = new Set(
    nextBrief.pendingAnswerReviews
      .filter((rev) => rev.status === "pending")
      .map((rev) => normalizeKey(rev.question))
  );
  const resolvedQuestionKeys = new Set<string>([
    ...nextBrief.pendingAnswerReviews
      .filter(
        (rev) =>
          rev.status === "decided" &&
          (rev.decision === "confirm" || rev.decision === "exclude")
      )
      .map((rev) => normalizeKey(rev.question)),
    ...(prevBrief.answeredQuestions ?? [])
      .filter(
        (ans) =>
          (ans.decision === "confirm" || ans.decision === "exclude") &&
          !pendingQuestionKeys.has(normalizeKey(ans.question))
      )
      .map((ans) => normalizeKey(ans.question)),
  ]);

  const filteredExtractedQuestions = nextBrief.questions.filter((q) => {
    const qKey = normalizeKey(q.question);
    if (pendingQuestionKeys.has(qKey)) return true;
    if (q.findingId && promotedFindingIds.has(q.findingId)) return false;
    if (resolvedQuestionKeys.has(qKey)) return false;
    return true;
  });

  const mergedQuestions: RankedQuestion[] = [...filteredExtractedQuestions];
  const seenQuestionKeys = new Set(
    mergedQuestions.map((q) => normalizeKey(q.question))
  );
  const usedQuestionIds = new Set(mergedQuestions.map((q) => q.id));

  for (const uq of prevBrief.questions.filter((q) => q.origin === "user")) {
    const key = normalizeKey(uq.question);
    if (seenQuestionKeys.has(key) || resolvedQuestionKeys.has(key)) continue;
    seenQuestionKeys.add(key);
    mergedQuestions.push({
      ...uq,
      id: makeUniqueId(uq.id, usedQuestionIds),
      findingId: uq.findingId ? (oldToNewFindingId.get(uq.findingId) ?? uq.findingId) : undefined,
    });
  }

  nextBrief.questions = mergedQuestions
    .sort((a, b) => BLOCKER_WEIGHT[b.blockerLevel] - BLOCKER_WEIGHT[a.blockerLevel])
    .map((q, idx) => ({ ...q, rank: idx + 1 }));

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
    appliedReplyIds: params.entry.appliedReplyIds,
    clientFeedbacks: params.entry.clientFeedbacks,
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
