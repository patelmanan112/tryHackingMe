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
  classifyAllOccurrencesNegation,
  extractNegatedExclusions,
} from "./negation.js";

const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;

function prevCharAt(text: string, index: number): string | null {
  if (index <= 0) return null;
  const code = text.codePointAt(index - 1);
  if (code === undefined) return null;
  // Handle surrogate pairs cleanly
  if (index >= 2) {
    const high = text.charCodeAt(index - 2);
    const low = text.charCodeAt(index - 1);
    if (high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff) {
      return text.slice(index - 2, index);
    }
  }
  return String.fromCodePoint(code);
}

function nextCharAt(text: string, index: number): string | null {
  if (index >= text.length) return null;
  const code = text.codePointAt(index);
  return code === undefined ? null : String.fromCodePoint(code);
}

/**
 * Verifies that `quote` appears verbatim in `inputText` on whole-word / whole-phrase
 * boundaries (Unicode-aware and punctuation safe), rejecting partial-word substrings
 * such as "app" inside "happy".
 */
export function containsExactWholePhrase(
  inputText: string,
  quote: string,
  caseInsensitive = false
): boolean {
  if (!quote) return false;
  const haystack = caseInsensitive ? inputText.toLowerCase() : inputText;
  const needle = caseInsensitive ? quote.toLowerCase() : quote;

  const chars = Array.from(needle);
  const firstChar = chars[0];
  const lastChar = chars[chars.length - 1];
  const needLeftBoundary = Boolean(firstChar && WORD_CHAR_RE.test(firstChar));
  const needRightBoundary = Boolean(lastChar && WORD_CHAR_RE.test(lastChar));

  let from = 0;
  while (from <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, from);
    if (idx === -1) return false;

    const prev = prevCharAt(haystack, idx);
    const next = nextCharAt(haystack, idx + needle.length);
    const leftOk = !needLeftBoundary || prev === null || !WORD_CHAR_RE.test(prev);
    const rightOk = !needRightBoundary || next === null || !WORD_CHAR_RE.test(next);

    if (leftOk && rightOk) {
      return true;
    }
    from = idx + 1;
  }

  return false;
}

const CHECKLIST_TECH_TERMS_RE =
  /\b(iOS(?:\s+app)?|Android(?:\s+app)?|React\s+Native|Flutter|Swift|Kotlin|WordPress|Shopify|Webflow|Wix|Squarespace|React|Next\.?js|Vue|Angular|Node\.?js|Django|Laravel|Stripe|PayPal|Razorpay|Square|Twilio|SendGrid|Mailchimp|HubSpot|Salesforce|Zapier|Firebase|Supabase|AWS|Azure|GCP|PostgreSQL|Postgres|MongoDB|MySQL|GraphQL|OAuth|SAML|SSO|MFA|2FA|HIPAA|SOC\s?2|GDPR|CRM|ERP|CMS|MLS|IDX|OpenAI|Gemini|Claude|chatbot|mobile\s+app|admin\s+dashboard|admin\s+panel|booking\s+system|e-?commerce|gallery|blog|login|authentication|payments?|analytics|API)\b/gi;

const CHECKLIST_ACTION_AND_STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "for",
  "of",
  "on",
  "in",
  "at",
  "to",
  "from",
  "by",
  "with",
  "within",
  "as",
  "into",
  "per",
  "via",
  "up",
  "out",
  "our",
  "your",
  "this",
  "that",
  "stated",
  "confirmed",
  // Normal checklist action verbs
  "build",
  "implement",
  "add",
  "create",
  "develop",
  "design",
  "configure",
  "setup",
  "set",
  "integrate",
  "connect",
  "enable",
  "include",
  "execute",
  "deliver",
  "support",
  "align",
  "target",
  "prepare",
  "verify",
  "handle",
  "ship",
  "launch",
  "make",
  // Neutral template nouns used in verified titles
  "scope",
  "feature",
  "features",
  "section",
  "workflow",
  "requirements",
  "requirement",
  "item",
  "items",
]);

function isWordRepresentedInInput(word: string, inputText: string): boolean {
  if (containsExactWholePhrase(inputText, word, true)) {
    return true;
  }
  // Allow simple singular/plural inflection of an explicit word in client text
  if (word.length >= 4 && word.endsWith("s")) {
    if (containsExactWholePhrase(inputText, word.slice(0, -1), true)) {
      return true;
    }
  } else if (word.length >= 3) {
    if (containsExactWholePhrase(inputText, `${word}s`, true)) {
      return true;
    }
  }
  return false;
}

function findUnverifiedChecklistTerms(title: string, inputText: string): string[] {
  const unverified: string[] = [];
  for (const m of title.matchAll(CHECKLIST_TECH_TERMS_RE)) {
    const term = m[0];
    if (!term) continue;
    if (!containsExactWholePhrase(inputText, term, true)) {
      if (!unverified.includes(term)) {
        unverified.push(term);
      }
    }
  }

  // Flag titles whose main content words are mostly absent from the client text
  const tokens = title.match(/[\p{L}\p{N}]+/gu) ?? [];
  const mainWords: string[] = [];
  for (const token of tokens) {
    if (token.length < 2 && !/^\d+$/.test(token)) continue;
    if (CHECKLIST_ACTION_AND_STOPWORDS.has(token.toLowerCase())) continue;
    mainWords.push(token);
  }

  const absentMainWords = mainWords.filter(
    (word) => !isWordRepresentedInInput(word, inputText)
  );
  if (mainWords.length > 0 && absentMainWords.length * 2 > mainWords.length) {
    for (const word of absentMainWords) {
      if (!unverified.includes(word)) {
        unverified.push(word);
      }
    }
  }

  return unverified;
}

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

  const downgradedNegatedFindings: Array<{ findingId: string; quote: string; isAmbiguous: boolean }> = [];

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
      if (quote.length > 0 && containsExactWholePhrase(inputText, quote)) {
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
      const primaryQuote = validQuotes[0]!;
      const hasAmbiguous = validQuotes.some(
        (q) => classifyAllOccurrencesNegation(inputText, q) === "ambiguous"
      );
      const clarifyQuestion = `You mentioned "${primaryQuote}" alongside tentative or negative phrasing — should "${primaryQuote}" be excluded from v1 or included in scope?`;
      downgradedNegatedFindings.push({
        findingId: finding.id,
        quote: primaryQuote,
        isAmbiguous: hasAmbiguous,
      });
      warnings.push(
        `Finding "${finding.id}" (${finding.category}) was downgraded from CONFIRMED because "${primaryQuote}" appears in a ${hasAmbiguous ? "hedged/ambiguous negation" : "negated"} clause.`
      );
      return {
        ...finding,
        status: "UNCLEAR",
        quotes: validQuotes,
        question: finding.question ?? clarifyQuestion,
        origin: "extracted",
        flaggedForReview: true,
        reviewReason: hasAmbiguous
          ? "Downgraded from CONFIRMED: negation was ambiguous — needs client clarification."
          : "Downgraded from CONFIRMED: quoted phrase was excluded/negated by the client.",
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

  const findingById = new Map(findings.map((f) => [f.id, f]));

  const checklist: ChecklistItem[] = [];
  for (const item of extraction.checklist) {
    const validFindingIds = item.findingIds.filter((id) => confirmedIds.has(id));
    if (validFindingIds.length > 0) {
      const unverifiedTerms = findUnverifiedChecklistTerms(item.title, inputText);
      let safeTitle = item.title;
      if (unverifiedTerms.length > 0) {
        const verifiedQuotes = validFindingIds
          .flatMap((id) => findingById.get(id)?.quotes ?? [])
          .filter((q, idx, arr) => arr.indexOf(q) === idx);
        safeTitle =
          verifiedQuotes.length > 0
            ? `Deliver confirmed scope: ${verifiedQuotes.join(", ")}`
            : "Deliver confirmed scope item";
        warnings.push(
          `Checklist item "${item.id}" ("${item.title}") named unverified terms (${unverifiedTerms.join(", ")}) not found in client text and was replaced with "${safeTitle}".`
        );
      }

      checklist.push({
        ...item,
        title: safeTitle,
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

  // Ensure any finding downgraded due to negation/ambiguous negation has a client question
  const referencedFindingIds = new Set(
    questions.map((q) => q.findingId).filter((id): id is string => Boolean(id))
  );
  for (const downgraded of downgradedNegatedFindings) {
    if (referencedFindingIds.has(downgraded.findingId)) continue;
    const f = findingById.get(downgraded.findingId);
    const qText =
      f?.question ??
      `Should "${downgraded.quote}" be included in v1 scope or left out?`;
    questions.push({
      id: `q_neg_${downgraded.findingId}`,
      rank: questions.length + 1,
      question: qText,
      blockerLevel: downgraded.isAmbiguous ? "high" : "medium",
      rationale:
        "Ambiguous or downgraded exclusions must be explicitly confirmed with the client.",
      findingId: downgraded.findingId,
      origin: "extracted",
    });
    referencedFindingIds.add(downgraded.findingId);
  }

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
      (q, i, arr) =>
        q.length > 0 &&
        containsExactWholePhrase(inputText, q) &&
        arr.indexOf(q) === i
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
