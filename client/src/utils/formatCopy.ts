import {
  MISSING_EVIDENCE_PLACEHOLDER,
  type AnalyzedBrief,
  type ChecklistItem,
  type ContradictionFlag,
  type Finding,
  type ManualVerificationItem,
  type RankedQuestion,
  type SourceType,
  type UpcomingQuestion,
} from "../../../shared/schema.js";

import type {
  AnswerReviewDecision,
  PendingAnswerReviewItem,
} from "./clarificationLink.js";

export interface MilestonePlanItem {
  id: string;
  phase: string;
  deliverables: string;
  estimate: string;
  origin: "user";
}

export interface ExclusionItem {
  id: string;
  label: string;
  rationale: string;
  origin: "user";
}

export interface AnsweredQuestionRecord {
  id: string;
  question: string;
  answer: string;
  decision?: AnswerReviewDecision;
  clientName?: string;
  clientMessage?: string;
  answeredAt: string;
  findingId?: string;
}

export type ChangeRequestVerdict =
  | "IN_SCOPE"
  | "CONFLICT"
  | "NEW_REQUEST"
  | "NEEDS_REVIEW";

export type ChangeRequestDecision = "accepted" | "declined" | "parked";

export interface LockedScopeSnapshot {
  lockedAt: string;
  confirmedFindings: Array<{
    id: string;
    category: string;
    quotes: string[];
  }>;
  checklistTitles: string[];
  exclusions: Array<{
    id: string;
    label: string;
    rationale: string;
  }>;
}

export interface ChangeRequestLogEntry {
  id: string;
  detectedAt: string;
  decidedAt?: string;
  clientMessage: string;
  clientWords: string;
  clientQuote: string;
  category: string;
  verdict: ChangeRequestVerdict;
  decision: ChangeRequestDecision;
  evidenceQuote?: string;
  lockedAt: string;
  checklistTitle?: string;
}

export interface EditableBriefState {
  projectTitle: string;
  titleEditedByUser: boolean;
  summary: string;
  summaryEditedByUser: boolean;
  sourceType: SourceType;
  findings: Finding[];
  checklist: ChecklistItem[];
  questions: RankedQuestion[];
  answeredQuestions?: AnsweredQuestionRecord[];
  pendingAnswerReviews?: PendingAnswerReviewItem[];
  upcomingQuestions: UpcomingQuestion[];
  manualVerifications: ManualVerificationItem[];
  contradictions: ContradictionFlag[];
  milestones: MilestonePlanItem[];
  exclusions: ExclusionItem[];
  lockedScope?: LockedScopeSnapshot;
  changeRequests?: ChangeRequestLogEntry[];
}

export function formatQuestionsForCopy(
  questions: RankedQuestion[],
  upcomingQuestions: UpcomingQuestion[] = []
): string {
  if (questions.length === 0 && upcomingQuestions.length === 0) {
    return "No open questions.";
  }
  const lines: string[] = [];

  if (questions.length > 0) {
    lines.push("Required Questions to Ask Now (ordered by priority):", "");
    for (let idx = 0; idx < questions.length; idx++) {
      const q = questions[idx]!;
      const originTag = q.origin === "user" ? " [Added/edited by team]" : "";
      lines.push(
        `${idx + 1}. [${q.blockerLevel.toUpperCase()}] ${q.question}${originTag}`
      );
    }
  }

  if (upcomingQuestions.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("Upcoming / Next-Stage Questions:", "");
    for (let idx = 0; idx < upcomingQuestions.length; idx++) {
      const uq = upcomingQuestions[idx]!;
      const originTag = uq.origin === "user" ? " [Added/edited by team]" : "";
      lines.push(
        `${idx + 1}. [${uq.phase}] ${uq.question} (${uq.triggerCondition})${originTag}`
      );
    }
  }

  return lines.join("\n");
}

export function formatBriefAsMarkdown(
  brief: EditableBriefState,
  meta: Pick<AnalyzedBrief, "provider">
): string {
  const confirmed = brief.findings.filter((f) => f.status === "CONFIRMED");
  const unclear = brief.findings.filter((f) => f.status === "UNCLEAR");
  const missing = brief.findings.filter((f) => f.status === "MISSING");

  const pendingReviewsCount = (brief.pendingAnswerReviews ?? []).filter(
    (item) => item.status === "pending"
  ).length;

  const lines: string[] = [
    `# ${brief.projectTitle}${brief.titleEditedByUser ? " *(User-edited)*" : ""}`,
    "",
    "> **DRAFT — REQUIRES MANUAL REVIEW**",
    `> Source: ${brief.sourceType === "audio" ? "Transcribed Call / Audio" : "Pasted Client Request"} · Provider: ${meta.provider.name}. Client remains the authority on unresolved decisions.`,
    ...(pendingReviewsCount > 0
      ? [
          `> **Pending review:** ${pendingReviewsCount} client answer${pendingReviewsCount === 1 ? "" : "s"} awaiting review (excluded until confirmed).`,
        ]
      : []),
    "",
    "## Summary",
    `${brief.summary}${brief.summaryEditedByUser ? " *(User-edited)*" : ""}`,
    "",
    "## Confirmed Deliverables Checklist",
  ];

  const clientChecklist = brief.checklist.filter((c) => c.origin === "extracted");
  const userChecklist = brief.checklist.filter((c) => c.origin === "user");

  if (clientChecklist.length === 0) {
    lines.push("- No client-confirmed deliverables.");
  } else {
    for (const item of clientChecklist) {
      const box = item.completed ? "[x]" : "[ ]";
      lines.push(
        `- ${box} ${item.title} *(Confirmed evidence: ${item.findingIds.join(", ")})*`
      );
    }
  }

  if (userChecklist.length > 0) {
    lines.push("", "### User-Added / Edited Checklist Items (Not Client-Confirmed)");
    for (const item of userChecklist) {
      const box = item.completed ? "[x]" : "[ ]";
      lines.push(`- ${box} ${item.title} *(User-added/edited — confirm with client)*`);
    }
  }

  lines.push("", "## Evidence Findings");

  const renderGroup = (title: string, items: Finding[]) => {
    lines.push("", `### ${title} (${items.length})`);
    if (items.length === 0) {
      lines.push("- None");
      return;
    }
    for (const f of items) {
      const originLabel =
        f.origin === "user" ? " [User-added/edited — NOT client-confirmed]" : "";
      const reviewLabel = f.flaggedForReview ? " [NEEDS REVIEW]" : "";
      const evidence =
        f.status === "MISSING"
          ? MISSING_EVIDENCE_PLACEHOLDER
          : f.quotes.length > 0
            ? f.quotes.map((q) => `"${q}"`).join(", ")
            : "No verified quote";
      lines.push(
        `- **${f.id.toUpperCase()} · ${f.category}**${originLabel}${reviewLabel}: ${f.explanation}`
      );
      lines.push(`  - Evidence: ${evidence}`);
      if (f.question) {
        lines.push(`  - Question: ${f.question}`);
      }
    }
  };

  renderGroup("CONFIRMED", confirmed);
  renderGroup("UNCLEAR", unclear);
  renderGroup("MISSING", missing);

  lines.push("", "## Required Questions to Ask Client");
  if (brief.questions.length === 0) {
    lines.push("- None");
  } else {
    for (let i = 0; i < brief.questions.length; i++) {
      const q = brief.questions[i]!;
      const userTag = q.origin === "user" ? " *(User-added/edited)*" : "";
      lines.push(
        `${i + 1}. **[${q.blockerLevel.toUpperCase()}]** ${q.question}${userTag} — *${q.rationale}*`
      );
    }
  }

  lines.push("", "## Upcoming / Next-Stage Questions");
  if (brief.upcomingQuestions.length === 0) {
    lines.push("- None");
  } else {
    for (let i = 0; i < brief.upcomingQuestions.length; i++) {
      const uq = brief.upcomingQuestions[i]!;
      const userTag = uq.origin === "user" ? " *(User-added/edited)*" : "";
      lines.push(
        `${i + 1}. **[${uq.phase}]** ${uq.question}${userTag} — *When: ${uq.triggerCondition}*`
      );
    }
  }

  lines.push("", "## Manual Verifications & Internal Actions");
  if (brief.manualVerifications.length === 0) {
    lines.push("- None");
  } else {
    for (const mv of brief.manualVerifications) {
      const box = mv.completed ? "[x]" : "[ ]";
      const userTag =
        mv.origin === "user" ? " *(User-added/edited — internal)*" : "";
      lines.push(
        `- ${box} **[${mv.kind.toUpperCase()}]** ${mv.title}${userTag} — *${mv.rationale}*`
      );
    }
  }

  if (brief.milestones.length > 0) {
    lines.push("", "## Proposed Milestones & Effort Plan *(User-planned — NOT client-approved)*");
    for (const m of brief.milestones) {
      lines.push(`- **${m.phase}** (${m.estimate}): ${m.deliverables}`);
    }
  }

  if (brief.exclusions.length > 0) {
    lines.push("", "## Explicit Out-of-Scope Exclusions *(User-added — confirm with client)*");
    for (const ex of brief.exclusions) {
      lines.push(`- **Excluded:** ${ex.label} — *${ex.rationale}*`);
    }
  }

  if (brief.contradictions.length > 0) {
    lines.push("", "## Contradictions & Hidden Risks");
    for (const c of brief.contradictions) {
      const qStr = c.quotes.map((q) => `"${q}"`).join(" vs. ");
      lines.push(
        `- **[${c.severity.toUpperCase()}] ${c.title}** (${c.category}): ${c.explanation} *(Quotes: ${qStr})* — *Mitigation: ${c.recommendation}*`
      );
    }
  }

  if ((brief.answeredQuestions?.length ?? 0) > 0) {
    lines.push("", "## Client Answers & Message");
    for (const ans of brief.answeredQuestions!) {
      const who = ans.clientName ? ` (${ans.clientName})` : "";
      lines.push(`- **Q:** ${ans.question}`);
      lines.push(`  - **Client Answer${who}:** ${ans.answer}`);
      if (ans.clientMessage) {
        lines.push(`  - **Client Message:** ${ans.clientMessage}`);
      }
    }
  }

  lines.push("", "## Change requests");
  const changeRequests = brief.changeRequests ?? [];
  if (changeRequests.length === 0) {
    lines.push(
      brief.lockedScope
        ? `- No change requests logged since scope lock (${brief.lockedScope.lockedAt.slice(0, 10)}).`
        : "- Scope not locked — no change requests logged."
    );
  } else {
    for (const cr of changeRequests) {
      const evidencePart = cr.evidenceQuote ? ` · Evidence: "${cr.evidenceQuote}"` : "";
      const addedPart = cr.checklistTitle ? ` · Added checklist: "${cr.checklistTitle}"` : "";
      lines.push(
        `- **[${cr.verdict} -> ${cr.decision}]** (${cr.detectedAt.slice(0, 16).replace("T", " ")}): "${cr.clientWords}"${evidencePart}${addedPart}`
      );
    }
  }

  return lines.join("\n");
}
