import {
  classifyAllOccurrencesNegation,
  extractNegatedExclusions,
} from "../../../server/validation/negation.js";
import type { AnalyzedBrief, ChecklistItem, Finding } from "../../../shared/schema.js";
import type {
  ChangeRequestDecision,
  ChangeRequestLogEntry,
  ChangeRequestVerdict,
  EditableBriefState,
  ExclusionItem,
  LockedScopeSnapshot,
} from "./formatCopy.js";

export interface ChangeRequestCandidateItem {
  id: string;
  detectedAt: string;
  clientMessage: string;
  clientWords: string;
  clientQuote: string;
  category: string;
  verdict: ChangeRequestVerdict;
  evidenceQuote?: string;
  lockedAt: string;
  matchedConfirmedFindingId?: string;
  defaultChecklistTitle: string;
  draftReply?: string;
}

const HEDGING_OR_DEFERRED_REGEX =
  /\b(?:maybe|perhaps|possibly|might|later|phase\s*(?:2|two)|eventually|someday|future|not\s+sure|unsure|undecided|tbd|could\s+be)\b/i;

const INSIDE_QUOTE_NEGATION_REGEX =
  /\b(?:no(?!\s+(?:later\s+than|rush|problem|problems|worries)\b)|not|don'?t\s+(?:need|want|require)|doesn'?t\s+(?:need|want|require)|won'?t\s+need|no\s+longer|anymore|without|skip(?:ping|ped)?|exclud(?:e|ing|ed)|leav(?:e|ing)\s+out|left\s+out)\b/i;

const GENERIC_CATEGORIES = new Set([
  "core deliverable",
  "feature",
  "features",
  "integrations",
  "integration",
  "technical requirement",
  "client clarification",
  "unresolved choice",
]);

const CONCEPT_SYNONYM_GROUPS: string[][] = [
  ["payment", "payments", "stripe", "paypal", "razorpay", "checkout", "billing"],
  ["login", "auth", "authentication", "oauth", "sso", "signup"],
  ["mobile", "ios", "android", "flutter"],
  ["booking", "appointment", "calendar", "schedule", "callback"],
  ["blog", "cms", "articles", "posts"],
  ["gallery", "photos", "portfolio", "images", "media"],
  ["contact", "inquiry", "lead"],
];

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "need",
  "want",
  "add",
  "also",
  "use",
  "build",
  "can",
  "you",
  "let",
  "our",
  "anymore",
  "please",
  "website",
  "site",
  "system",
  "page",
]);

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");
}

function tokenizeMeaningful(value: string): string[] {
  const words = normalizeText(value).match(/[a-z0-9]+/g) ?? [];
  return words
    .map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w))
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function expandConcepts(tokens: string[]): Set<string> {
  const set = new Set<string>(tokens);
  for (const token of tokens) {
    for (const group of CONCEPT_SYNONYM_GROUPS) {
      if (group.some((g) => token === g || (g.length > 4 && g.endsWith("s") && token === g.slice(0, -1)))) {
        for (const alias of group) {
          set.add(alias.length > 4 && alias.endsWith("s") ? alias.slice(0, -1) : alias);
        }
      }
    }
  }
  return set;
}

function extractExclusionQuote(ex: { label: string; rationale: string }): string {
  const quoted = ex.rationale.match(/"([^"]+)"/);
  if (quoted?.[1]) return quoted[1];
  const afterColon = ex.label.includes(":") ? ex.label.split(":").slice(1).join(":").trim() : "";
  return afterColon || ex.label;
}

function scorePhraseMatch(
  candidateQuote: string,
  candidateCategory: string,
  targetQuotes: string[],
  targetCategory: string
): "quote_exact" | "category_exact" | "partial" | "none" {
  const normCand = normalizeText(candidateQuote);
  const candTokens = tokenizeMeaningful(candidateQuote);

  for (const q of targetQuotes) {
    const normTarget = normalizeText(q);
    if (!normTarget || !normCand) continue;
    if (normCand === normTarget) return "quote_exact";
    // Whole-phrase boundary containment
    const escapedTarget = normTarget.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedCand = normCand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      new RegExp(`\\b${escapedTarget}\\b`, "i").test(normCand) ||
      new RegExp(`\\b${escapedCand}\\b`, "i").test(normTarget)
    ) {
      return "quote_exact";
    }
  }

  const targetTokenSet = new Set(targetQuotes.flatMap((t) => tokenizeMeaningful(t)));
  if (candTokens.length > 0 && targetTokenSet.size > 0) {
    const overlap = candTokens.filter((t) => targetTokenSet.has(t));
    if (overlap.length > 0 && overlap.length === candTokens.length) {
      return "quote_exact";
    }
    if (overlap.length > 0) {
      return "partial";
    }
  }

  const normCandCat = normalizeText(candidateCategory);
  const normTargetCat = normalizeText(targetCategory);
  if (
    normCandCat &&
    normCandCat === normTargetCat &&
    !GENERIC_CATEGORIES.has(normCandCat)
  ) {
    return "category_exact";
  }

  return "none";
}

function matchesExclusion(
  candidateQuote: string,
  candidateWords: string,
  exclusion: { label: string; rationale: string }
): boolean {
  const candConcepts = expandConcepts([
    ...tokenizeMeaningful(candidateQuote),
    ...tokenizeMeaningful(candidateWords),
  ]);
  const exConcepts = expandConcepts([
    ...tokenizeMeaningful(exclusion.label),
    ...tokenizeMeaningful(exclusion.rationale),
  ]);
  for (const c of candConcepts) {
    if (exConcepts.has(c)) return true;
  }
  return false;
}

function findSentenceContaining(fullText: string, needle: string): string {
  const sentences = fullText
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const normNeedle = normalizeText(needle);
  const match = sentences.find((s) => normalizeText(s).includes(normNeedle));
  return match ?? fullText.trim();
}

export function lockProjectBriefScope(
  brief: EditableBriefState,
  nowIso?: string
): EditableBriefState {
  const lockedAt = nowIso ?? new Date().toISOString();
  const snapshot: LockedScopeSnapshot = {
    lockedAt,
    confirmedFindings: brief.findings
      .filter((f) => f.status === "CONFIRMED")
      .map((f) => ({
        id: f.id,
        category: f.category,
        quotes: [...f.quotes],
      })),
    checklistTitles: brief.checklist.map((c) => c.title),
    exclusions: brief.exclusions.map((ex) => ({
      id: ex.id,
      label: ex.label,
      rationale: ex.rationale,
    })),
  };

  return {
    ...brief,
    lockedScope: snapshot,
  };
}

export function unlockProjectBriefScope(
  brief: EditableBriefState
): EditableBriefState {
  return {
    ...brief,
    lockedScope: undefined,
  };
}

export function formatChangeRequestCounter(
  changeRequests?: ChangeRequestLogEntry[]
): string {
  const list = changeRequests ?? [];
  const total = list.length;
  const accepted = list.filter((c) => c.decision === "accepted").length;
  const declined = list.filter((c) => c.decision === "declined").length;
  const parked = list.filter((c) => c.decision === "parked").length;
  return `${total} change request${total === 1 ? "" : "s"} since lock (${accepted} accepted, ${declined} declined, ${parked} parked)`;
}

export function buildChangeRequestDraftReply(params: {
  verdict: ChangeRequestVerdict;
  clientWords: string;
  clientQuote: string;
  category: string;
  evidenceQuote?: string;
  lockedAt: string;
}): string | undefined {
  const dateLabel = params.lockedAt.slice(0, 10);
  if (params.verdict === "NEW_REQUEST") {
    return `Hi — adding "${params.clientQuote}" was not included in the agreed project scope locked on ${dateLabel}. I can scope and quote this separately at [price] over [time]. Let me know if you would like a formal add-on estimate.`;
  }
  if (params.verdict === "CONFLICT") {
    const prior = params.evidenceQuote || "the previously agreed requirement";
    return `Hi — I noticed a conflict between our locked scope note ("${prior}" from ${dateLabel}) and your latest message ("${params.clientWords}"). Which direction should apply going forward?`;
  }
  return undefined;
}

export function classifyChangeRequestAnalysis(params: {
  newMessage: string;
  analysis: AnalyzedBrief;
  brief: EditableBriefState;
  nowIso?: string;
}): {
  items: ChangeRequestCandidateItem[];
  isDuplicateMessage: boolean;
} {
  const locked = params.brief.lockedScope;
  if (!locked) {
    return { items: [], isDuplicateMessage: false };
  }

  const cleanMessage = params.newMessage.trim();
  if (!cleanMessage) {
    return { items: [], isDuplicateMessage: false };
  }

  const normMsg = normalizeText(cleanMessage);
  const existingLog = params.brief.changeRequests ?? [];
  if (existingLog.some((entry) => normalizeText(entry.clientMessage) === normMsg)) {
    return { items: [], isDuplicateMessage: true };
  }

  const now = params.nowIso ?? new Date().toISOString();
  const candidates: Array<{
    quote: string;
    category: string;
    clientWords: string;
    isFallbackVague: boolean;
    isUnclearFromAnalyzer: boolean;
    isNegated: boolean;
    hasAmbiguousNegation: boolean;
  }> = [];

  // 1. Pull non-MISSING findings backed by quotes from analysis + explicitly negated scope exclusions
  const negatedTerms = extractNegatedExclusions(cleanMessage);
  const isFallbackDescription = (f: Finding) =>
    f.category === "Core Deliverable" &&
    f.status === "UNCLEAR" &&
    /does not name concrete deliverables/i.test(f.explanation);

  const concreteFindings = params.analysis.findings.filter(
    (f) => f.status !== "MISSING" && f.quotes.length > 0 && !isFallbackDescription(f)
  );

  // Separate real deliverable/scope findings from generic timeline/design/budget UNCLEAR qualifiers
  const hasConfirmedFinding = concreteFindings.some((f) => f.status === "CONFIRMED");
  const substantiveFindings = concreteFindings.filter(
    (f) =>
      f.status === "CONFIRMED" ||
      (f.status === "UNCLEAR" &&
        (Boolean(f.flaggedForReview) ||
          /ambiguous|negation|choice/i.test(f.reviewReason ?? f.explanation) ||
          (!hasConfirmedFinding &&
            !/(?:timeline|urgency|design|budget)/i.test(f.category))))
  );

  const seenQuotes = new Set<string>();
  for (const f of substantiveFindings) {
    const primaryQuote = f.quotes[0]!;
    const qKey = normalizeText(primaryQuote);
    // Suppress redundant full-sentence negation wrapper when a specific negated phrase inside it was extracted
    const wrapsSpecificNegation =
      INSIDE_QUOTE_NEGATION_REGEX.test(primaryQuote) &&
      negatedTerms.some((term) => {
        const nt = normalizeText(term);
        return qKey.length > nt.length && qKey.includes(nt);
      });
    if (wrapsSpecificNegation) continue;

    if (seenQuotes.has(qKey)) continue;
    seenQuotes.add(qKey);

    const negKind = classifyAllOccurrencesNegation(cleanMessage, primaryQuote);
    const hasNegInside = INSIDE_QUOTE_NEGATION_REGEX.test(primaryQuote);
    const hasAmbiguous =
      negKind === "ambiguous" ||
      Boolean(f.reviewReason && /ambiguous/i.test(f.reviewReason));
    const isNegated = negKind === "definite" || hasNegInside || hasAmbiguous;
    const clientWords = findSentenceContaining(cleanMessage, primaryQuote);

    candidates.push({
      quote: primaryQuote,
      category: f.category,
      clientWords,
      isFallbackVague: false,
      isUnclearFromAnalyzer:
        (!isNegated && f.status === "UNCLEAR") ||
        HEDGING_OR_DEFERRED_REGEX.test(clientWords),
      isNegated,
      hasAmbiguousNegation: hasAmbiguous,
    });
  }

  // 2. Catch explicitly negated scope exclusions (e.g. "We don't need a gallery anymore")
  for (const term of negatedTerms) {
    const qKey = normalizeText(term);
    if (seenQuotes.has(qKey)) continue;
    seenQuotes.add(qKey);
    const clientWords = findSentenceContaining(cleanMessage, term);
    const negKind = classifyAllOccurrencesNegation(cleanMessage, term);
    candidates.push({
      quote: term,
      category: "Scope Removal / Change",
      clientWords,
      isFallbackVague: false,
      isUnclearFromAnalyzer: false,
      isNegated: true,
      hasAmbiguousNegation: negKind === "ambiguous",
    });
  }

  // 3. If nothing concrete or negated matched, ignore generic acknowledgments like "Thanks, looks great!"
  if (candidates.length === 0) {
    return { items: [], isDuplicateMessage: false };
  }

  const items: ChangeRequestCandidateItem[] = candidates.map((cand, idx) => {
    let verdict: ChangeRequestVerdict = "NEW_REQUEST";
    let evidenceQuote: string | undefined;
    let matchedConfirmedFindingId: string | undefined;

    // Check against exclusions first
    const matchedEx = locked.exclusions.find((ex) =>
      matchesExclusion(cand.quote, cand.clientWords, ex)
    );
    if (matchedEx) {
      verdict = "CONFLICT";
      evidenceQuote = extractExclusionQuote(matchedEx);
    } else {
      // Check against locked CONFIRMED findings (quote match ranks ahead of category match)
      let bestQuoteExact: (typeof locked.confirmedFindings)[number] | undefined;
      let bestCatExact: (typeof locked.confirmedFindings)[number] | undefined;
      let bestPartial: (typeof locked.confirmedFindings)[number] | undefined;

      for (const cf of locked.confirmedFindings) {
        const matchScore = scorePhraseMatch(
          cand.quote,
          cand.category,
          cf.quotes,
          cf.category
        );
        if (matchScore === "quote_exact" && !bestQuoteExact) {
          bestQuoteExact = cf;
          break;
        }
        if (matchScore === "category_exact" && !bestCatExact) {
          bestCatExact = cf;
        } else if (matchScore === "partial" && !bestPartial) {
          bestPartial = cf;
        }
      }

      const bestExact = bestQuoteExact ?? bestCatExact;
      if (bestExact) {
        matchedConfirmedFindingId = bestExact.id;
        evidenceQuote = bestExact.quotes[0] ?? bestExact.category;
        if (cand.hasAmbiguousNegation || cand.isUnclearFromAnalyzer) {
          verdict = "NEEDS_REVIEW";
        } else if (cand.isNegated) {
          verdict = "CONFLICT";
        } else {
          verdict = "IN_SCOPE";
        }
      } else {
        // Fallback check against locked checklist titles (when quote wasn't on confirmedFindings directly)
        const matchedChecklistTitle = locked.checklistTitles.find(
          (title) =>
            scorePhraseMatch(cand.quote, cand.category, [title], "") === "quote_exact"
        );
        if (matchedChecklistTitle && !cand.hasAmbiguousNegation && !cand.isUnclearFromAnalyzer) {
          evidenceQuote = matchedChecklistTitle;
          verdict = cand.isNegated ? "CONFLICT" : "IN_SCOPE";
        } else {
          // Also check against live UNCLEAR / MISSING findings
          const matchingOpen = params.brief.findings.find(
            (f) =>
              (f.status === "UNCLEAR" || f.status === "MISSING") &&
              scorePhraseMatch(cand.quote, cand.category, f.quotes, f.category) !== "none"
          );

          if (
            bestPartial ||
            matchedChecklistTitle ||
            matchingOpen ||
            cand.hasAmbiguousNegation ||
            cand.isUnclearFromAnalyzer
          ) {
            verdict = "NEEDS_REVIEW";
            evidenceQuote =
              bestPartial?.quotes[0] ??
              matchedChecklistTitle ??
              matchingOpen?.quotes[0] ??
              matchingOpen?.category;
          } else {
            verdict = "NEW_REQUEST";
          }
        }
      }
    }

    const defaultChecklistTitle =
      verdict === "CONFLICT"
        ? `Resolve & update ${cand.category}: ${cand.quote}`
        : `Add ${cand.category}: ${cand.quote}`;

    const draftReply = buildChangeRequestDraftReply({
      verdict,
      clientWords: cand.clientWords,
      clientQuote: cand.quote,
      category: cand.category,
      evidenceQuote,
      lockedAt: locked.lockedAt,
    });

    return {
      id: `cr_cand_${Date.now()}_${idx + 1}`,
      detectedAt: now,
      clientMessage: cleanMessage,
      clientWords: cand.clientWords,
      clientQuote: cand.quote,
      category: cand.category,
      verdict,
      evidenceQuote,
      lockedAt: locked.lockedAt,
      matchedConfirmedFindingId,
      defaultChecklistTitle,
      draftReply,
    };
  });

  return { items, isDuplicateMessage: false };
}

export function applyChangeRequestDecision(params: {
  prevBrief: EditableBriefState;
  item: ChangeRequestCandidateItem;
  decision: ChangeRequestDecision;
  customChecklistTitle?: string;
  nowIso?: string;
}): {
  nextBrief: EditableBriefState;
  logEntry: ChangeRequestLogEntry;
} {
  const { prevBrief, item, decision, customChecklistTitle } = params;
  const now = params.nowIso ?? new Date().toISOString();
  const existingLog = prevBrief.changeRequests ?? [];

  const checklistTitle =
    decision === "accepted"
      ? (customChecklistTitle?.trim() || item.defaultChecklistTitle)
      : undefined;

  const logEntry: ChangeRequestLogEntry = {
    id: `cr_${Date.now()}_${existingLog.length + 1}`,
    detectedAt: item.detectedAt,
    decidedAt: now,
    clientMessage: item.clientMessage,
    clientWords: item.clientWords,
    clientQuote: item.clientQuote,
    category: item.category,
    verdict: item.verdict,
    decision,
    evidenceQuote: item.evidenceQuote,
    lockedAt: item.lockedAt,
    checklistTitle,
  };

  // Deduplicate log entries for the exact same message + quote
  const duplicate = existingLog.find(
    (e) =>
      normalizeText(e.clientMessage) === normalizeText(item.clientMessage) &&
      normalizeText(e.clientQuote) === normalizeText(item.clientQuote)
  );
  if (duplicate) {
    return { nextBrief: prevBrief, logEntry: duplicate };
  }

  let nextChecklist: ChecklistItem[] = prevBrief.checklist;
  let nextExclusions: ExclusionItem[] = prevBrief.exclusions;
  const nextFindings: Finding[] = prevBrief.findings;

  if (decision === "accepted" && checklistTitle) {
    nextChecklist = [
      ...prevBrief.checklist,
      {
        id: `cr_chk_${prevBrief.checklist.length + 1}_${Date.now().toString(36)}`,
        title: checklistTitle,
        findingIds: item.matchedConfirmedFindingId
          ? [item.matchedConfirmedFindingId]
          : [],
        origin: "user",
        completed: false,
      },
    ];
  } else if (decision === "declined" && item.verdict === "CONFLICT") {
    const label = `Change declined: ${item.clientQuote}`;
    const alreadyExists = prevBrief.exclusions.some(
      (ex) => normalizeText(ex.label) === normalizeText(label)
    );
    if (!alreadyExists) {
      nextExclusions = [
        ...prevBrief.exclusions,
        {
          id: `cr_ex_${prevBrief.exclusions.length + 1}_${Date.now().toString(36)}`,
          label,
          rationale: `Declined conflicting change request "${item.clientWords}"${
            item.evidenceQuote ? ` (conflicts with "${item.evidenceQuote}")` : ""
          }.`,
          origin: "user",
        },
      ];
    }
  }

  return {
    nextBrief: {
      ...prevBrief,
      findings: nextFindings,
      checklist: nextChecklist,
      exclusions: nextExclusions,
      changeRequests: [...existingLog, logEntry],
    },
    logEntry,
  };
}
