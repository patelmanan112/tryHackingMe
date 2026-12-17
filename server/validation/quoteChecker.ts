import {
  BLOCKER_WEIGHT,
  type ChecklistItem,
  type ContradictionFlag,
  type Finding,
  type ManualVerificationItem,
  type RankedQuestion,
  type RawLlmExtraction,
  type UpcomingQuestion,
} from "../../shared/schema.js";
import { detectDeterministicContradictions } from "../services/contradictionDetector.js";
import {
  areAllOccurrencesNegated,
  extractNegatedExclusions,
} from "./negation.js";

export interface ReconciliationResult {
  findings: Finding[];
  checklist: ChecklistItem[];
  questions: RankedQuestion[];
  upcomingQuestions: UpcomingQuestion[];
  manualVerifications: ManualVerificationItem[];
  contradictions: ContradictionFlag[];
  warnings: string[];
}

/**
 * Checks that every quote appears verbatim in the normalized input text.
 * - If any quote on a CONFIRMED finding fails, downgrades it to UNCLEAR and flags it for review.
 * - Removes unverified quotes from UNCLEAR findings and flags them for review.
 * - Reconciles checklist items so they only reference findings that remain CONFIRMED.
 * - Ensures questions are strictly ordered by blocker severity and rank.
 * - Adds manual verification items for any flagged findings.
 */
export function verifyAndReconcileExtraction(
  extraction: RawLlmExtraction,
  inputText: string
): ReconciliationResult {
  const warnings: string[] = [];

  const findings: Finding[] = extraction.findings.map((finding) => {
    if (finding.status === "MISSING") {
      return {
        ...finding,
        quotes: [],
        origin: "extracted",
      };
    }

    const validQuotes: string[] = [];
    let hasUnmatchedQuote = false;

    for (const quote of finding.quotes) {
      if (quote.length > 0 && inputText.includes(quote)) {
        if (!validQuotes.includes(quote)) {
          validQuotes.push(quote);
        }
      } else {
        hasUnmatchedQuote = true;
      }
    }

    if (finding.status === "CONFIRMED" && (hasUnmatchedQuote || validQuotes.length === 0)) {
      warnings.push(
        `Finding "${finding.id}" (${finding.category}) was downgraded from CONFIRMED to UNCLEAR because a quoted passage did not match the exact client text.`
      );
      return {
        ...finding,
        status: "UNCLEAR",
        quotes: validQuotes,
        origin: "extracted",
        flaggedForReview: true,
        reviewReason:
          "Downgraded from CONFIRMED: one or more quotes did not appear verbatim in the original request.",
      };
    }

    if (
      finding.status === "CONFIRMED" &&
      validQuotes.length > 0 &&
      validQuotes.every((q) => areAllOccurrencesNegated(inputText, q))
    ) {
      warnings.push(
        `Finding "${finding.id}" (${finding.category}) was downgraded from CONFIRMED because the client negated/excluded "${validQuotes[0]}".`
      );
      return {
        ...finding,
        status: "UNCLEAR",
        quotes: validQuotes,
        origin: "extracted",
        flaggedForReview: true,
        reviewReason:
          "Downgraded from CONFIRMED: quoted phrase was excluded/negated by the client.",
      };
    }

    if (finding.status === "UNCLEAR" && (hasUnmatchedQuote || validQuotes.length === 0)) {
      warnings.push(
        `Finding "${finding.id}" (${finding.category}) had an unverified quote removed and was flagged for manual review.`
      );
      return {
        ...finding,
        quotes: validQuotes,
        origin: "extracted",
        flaggedForReview: true,
        reviewReason:
          "One or more quotes did not appear verbatim in the original request.",
      };
    }

    return {
      ...finding,
      quotes: validQuotes,
      origin: "extracted",
    };
  });

  const confirmedIds = new Set(
    findings.filter((f) => f.status === "CONFIRMED").map((f) => f.id)
  );

  const checklist: ChecklistItem[] = [];
  for (const item of extraction.checklist) {
    const validFindingIds = item.findingIds.filter((id) => confirmedIds.has(id));
    if (validFindingIds.length > 0) {
      checklist.push({
        ...item,
        findingIds: validFindingIds,
        origin: "extracted",
      });
    } else {
      warnings.push(
        `Checklist item "${item.title}" was excluded because none of its referenced findings remained CONFIRMED.`
      );
    }
  }

  const questions: RankedQuestion[] = [...extraction.questions]
    .sort((a, b) => {
      const weightDiff = BLOCKER_WEIGHT[b.blockerLevel] - BLOCKER_WEIGHT[a.blockerLevel];
      if (weightDiff !== 0) return weightDiff;
      return a.rank - b.rank;
    })
    .map((q, index) => ({
      ...q,
      rank: index + 1,
      origin: "extracted",
    }));

  const upcomingQuestions: UpcomingQuestion[] = (
    extraction.upcomingQuestions ?? []
  ).map((uq) => ({
    ...uq,
    origin: "extracted",
  }));

  const flaggedVerifications: ManualVerificationItem[] = findings
    .filter((f) => f.flaggedForReview)
    .map((f, idx) => ({
      id: `mv_flag_${idx + 1}`,
      kind: "verify",
      title: `Verify unmatched quote on ${f.id.toUpperCase()} (${f.category})`,
      rationale:
        f.reviewReason ??
        "Quote verification flagged this finding for manual human review.",
      relatedFindingId: f.id,
      completed: false,
      origin: "extracted",
    }));

  const manualVerifications: ManualVerificationItem[] = [
    ...flaggedVerifications,
    ...(extraction.manualVerifications ?? []).map((mv) => ({
      ...mv,
      origin: "extracted" as const,
    })),
  ];

  // Verify every quote on model-extracted contradictions and merge deterministic cross-constraint checks
  const verifiedContradictions: ContradictionFlag[] = [];
  for (const flag of extraction.contradictions ?? []) {
    const validQuotes = flag.quotes.filter(
      (q, i, arr) => q.length > 0 && inputText.includes(q) && arr.indexOf(q) === i
    );
    if (validQuotes.length === 0) {
      warnings.push(
        `Risk flag "${flag.title}" was dropped because none of its supporting quotes appeared verbatim in the client request.`
      );
      continue;
    }
    verifiedContradictions.push({
      ...flag,
      quotes: validQuotes,
      origin: "extracted",
    });
  }

  for (const autoFlag of detectDeterministicContradictions(inputText)) {
    const duplicate = verifiedContradictions.some(
      (existing) =>
        existing.category.toLowerCase() === autoFlag.category.toLowerCase() ||
        autoFlag.quotes.every((q) => existing.quotes.includes(q))
    );
    if (!duplicate) {
      verifiedContradictions.push({
        ...autoFlag,
        id: `contra_${verifiedContradictions.length + 1}`,
      });
    }
  }

  const negatedExclusions = extractNegatedExclusions(inputText);
  if (negatedExclusions.length > 0) {
    warnings.push(
      `Excluded by client (not confirmed in scope or checklist): ${negatedExclusions.join(", ")}.`
    );
  }

  return {
    findings,
    checklist,
    questions,
    upcomingQuestions,
    manualVerifications,
    contradictions: verifiedContradictions,
    warnings,
  };
}
