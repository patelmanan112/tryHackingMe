export type NegationKind = "none" | "definite" | "ambiguous";

const NEGATION_TRIGGER_REGEX =
  /\b(?:no(?!\s+(?:later\s+than|rush|problem|problems|worries)\b)|not|without|never|neither|nor|don't\s+need|do\s+not\s+need|doesn't\s+need|does\s+not\s+need|don't\s+want|do\s+not\s+want|doesn't\s+want|does\s+not\s+want|don't\s+require|do\s+not\s+require|won't\s+need|will\s+not\s+need|skip(?:ping|ped)?|exclud(?:e|ing|ed)|leav(?:e|ing)\s+out|left\s+out)\b(?!\s+only\b)/i;

const SENTENCE_SPLIT_REGEX = /[.;!?\n\u2013\u2014]/;

// Pivots that end an earlier negative scope and open an affirmative clause
const AFFIRMATIVE_PIVOT_REGEX =
  /\b(?:but(?:\s+also)?|however|instead|just)\b|(?:,|;)\s*only\b|\b(?:and|yet)\s+(?:we\s+|i\s+|they\s+|you\s+|users?\s+)?(?:only\s+|also\s+)?(?:need|want|require|must\s+have|would\s+like|add|build|include)\b|(?:,|;)\s*(?:we\s+|i\s+|they\s+)?(?:only\s+)?(?:need|want|require|must\s+have|would\s+like|add|build)\b|\bwith\s+no\s+[a-z0-9-]+(?:\s+[a-z0-9-]+)?\s+and\b/gi;

// Completed post-item negative predicate followed by a clause conjunction ("Stripe is not needed and ...")
const FINISHED_POST_NEG_AND_REGEX =
  /\b(?:needed|required|wanted|necessary|included|skipped|excluded)\s+(?:and|yet)\b/gi;

// Finite/imperative clause verbs that indicate a comma-separated segment is its own independent clause
const CLAUSE_VERB_REGEX =
  /\b(?:is|are|was|were|be|been|being|am|has|have|had|will|won't|would|can|can't|cannot|could|should|must|shall|may|might|do|does|did|don't|doesn't|didn't|isn't|aren't|wasn't|weren't|need|needs|needed|want|wants|wanted|require|requires|required|add|adds|added|build|builds|implement|implements|include|includes|enable|enables|keep|keeps|provide|provides|ship|integrate|create|skip|skipping|skipped|exclude|excluding|excluded|leave\s+out|leaving\s+out|left\s+out)\b|\b(?:we|you|i|they|he|she|it|please)\s+[a-z]+\b/i;

const POST_NEGATION_IMMEDIATE_RE =
  /^(?:\s+[A-Za-z0-9-]{1,20}){0,2}\s+(?:(?:is|are|was|were|should\s+be|will\s+be|can\s+be)\s+(?:actually\s+|currently\s+)?(?:(?:(?:probably|possibly|maybe|perhaps|likely)\s+)?(?:not|no\s+longer)\s+(?:needed|required|wanted|necessary|included)|(?:skipped|excluded|left\s+out))|(?:isn't|aren't|ain't|won't\s+be|will\s+not\s+be|might\s+not\s+be|may\s+not\s+be)\s+(?:really\s+|strictly\s+)?(?:needed|required|wanted|necessary|included))\b/i;

const POST_NEGATION_COMPOUND_RE =
  /^(?:\s+(?:and|or)\s+[A-Za-z0-9-]+(?:\s+[A-Za-z0-9-]+)?)\s+(?:are\s+(?:not|no\s+longer)|aren't|won't\s+be|will\s+not\s+be|might\s+not\s+be|may\s+not\s+be)\s+(?:needed|required|wanted|necessary|included)\b/i;

const AMBIGUOUS_NEGATION_CUE_REGEX =
  /\b(?:maybe|perhaps|probably|possibly|likely|might|may|could|unsure|not\s+sure|uncertain|don't\s+think|doesn't\s+think|do\s+not\s+think|does\s+not\s+think|not\s+certain|if\s+possible|unless|hopefully)\b/i;

function normalizeApostrophes(text: string): string {
  return text.replace(/[\u2018\u2019]/g, "'");
}

function advancePastTokenIfNoLength(text: string, startIndex: number): number {
  let i = startIndex;
  while (i < text.length && /[A-Za-z0-9_-]/.test(text[i]!)) {
    i += 1;
  }
  return i;
}

function findSentenceStart(text: string, index: number): number {
  for (let i = index - 1; i >= 0; i--) {
    if (SENTENCE_SPLIT_REGEX.test(text[i]!)) {
      return i + 1;
    }
  }
  return 0;
}

function findCommaClauseBounds(
  text: string,
  sentenceStart: number,
  matchStartIndex: number
): { start: number; end: number } {
  let start = sentenceStart;
  for (let i = matchStartIndex - 1; i >= sentenceStart; i--) {
    if (text[i] === ",") {
      start = i + 1;
      break;
    }
  }
  let end = text.length;
  for (let i = matchStartIndex; i < text.length; i++) {
    if (text[i] === "," || SENTENCE_SPLIT_REGEX.test(text[i]!)) {
      end = i;
      break;
    }
  }
  return { start, end };
}

function hasPostItemNegation(normalizedText: string, afterIndex: number): string | null {
  if (afterIndex >= normalizedText.length) return null;
  const fragment =
    normalizedText.slice(afterIndex).split(/[.;!?\n,]|(?:\b(?:but|however)\b)/i)[0] ??
    "";
  if (
    POST_NEGATION_IMMEDIATE_RE.test(fragment) ||
    POST_NEGATION_COMPOUND_RE.test(fragment)
  ) {
    return fragment;
  }
  return null;
}

/**
 * Classifies whether a match at `matchStartIndex` in `inputText` is under
 * no negation ("none"), clear negation ("definite"), or hedged/uncertain negation ("ambiguous").
 */
export function classifyNegationInClause(
  inputText: string,
  matchStartIndex: number,
  matchLength = 0
): NegationKind {
  const normalized = normalizeApostrophes(inputText);
  const sentenceStart = findSentenceStart(normalized, matchStartIndex);
  const commaBounds = findCommaClauseBounds(normalized, sentenceStart, matchStartIndex);
  const fullCommaClause = normalized.slice(commaBounds.start, commaBounds.end);
  const commaEndedPriorNegation =
    commaBounds.start > sentenceStart && CLAUSE_VERB_REGEX.test(fullCommaClause);

  if (matchStartIndex > 0) {
    const scopeStart = commaEndedPriorNegation ? commaBounds.start : sentenceStart;
    let clausePrefix = normalized.slice(scopeStart, matchStartIndex);

    // If the clause pivots affirmatively or completes a negative predicate before "and", reset prefix
    let lastPivotEnd = 0;
    for (const pivot of clausePrefix.matchAll(AFFIRMATIVE_PIVOT_REGEX)) {
      const end = (pivot.index ?? 0) + pivot[0].length;
      if (end > lastPivotEnd) lastPivotEnd = end;
    }
    for (const finished of clausePrefix.matchAll(FINISHED_POST_NEG_AND_REGEX)) {
      const end = (finished.index ?? 0) + finished[0].length;
      if (end > lastPivotEnd) lastPivotEnd = end;
    }
    if (lastPivotEnd > 0) {
      clausePrefix = clausePrefix.slice(lastPivotEnd);
    }

    if (NEGATION_TRIGGER_REGEX.test(clausePrefix)) {
      const tailFragment = normalized
        .slice(matchStartIndex)
        .split(SENTENCE_SPLIT_REGEX)[0] ?? "";
      if (
        AMBIGUOUS_NEGATION_CUE_REGEX.test(clausePrefix) ||
        AMBIGUOUS_NEGATION_CUE_REGEX.test(tailFragment)
      ) {
        return "ambiguous";
      }
      return "definite";
    }
  }

  const afterStart =
    matchLength > 0
      ? matchStartIndex + matchLength
      : advancePastTokenIfNoLength(normalized, matchStartIndex);
  const postFragment = hasPostItemNegation(normalized, afterStart);
  if (postFragment) {
    if (
      AMBIGUOUS_NEGATION_CUE_REGEX.test(fullCommaClause) ||
      AMBIGUOUS_NEGATION_CUE_REGEX.test(postFragment)
    ) {
      return "ambiguous";
    }
    return "definite";
  }

  return "none";
}

/**
 * Checks whether a match at `matchStartIndex` in `inputText` falls under any
 * negation trigger within the same clause (definite or ambiguous).
 */
export function isMatchNegatedInClause(
  inputText: string,
  matchStartIndex: number,
  matchLength = 0
): boolean {
  return classifyNegationInClause(inputText, matchStartIndex, matchLength) !== "none";
}

/**
 * Classifies negation across every exact occurrence of `quote` in `inputText`.
 * If any occurrence is non-negated, returns "none" so confirmed requirements survive.
 */
export function classifyAllOccurrencesNegation(
  inputText: string,
  quote: string
): NegationKind {
  if (!quote) return "none";
  let searchFrom = 0;
  let foundAny = false;
  let hasAmbiguous = false;

  while (searchFrom < inputText.length) {
    const idx = inputText.indexOf(quote, searchFrom);
    if (idx === -1) break;
    foundAny = true;
    const kind = classifyNegationInClause(inputText, idx, quote.length);
    if (kind === "none") {
      return "none";
    }
    if (kind === "ambiguous") {
      hasAmbiguous = true;
    }
    searchFrom = idx + quote.length;
  }

  if (!foundAny) return "none";
  return hasAmbiguous ? "ambiguous" : "definite";
}

/**
 * Checks whether every exact occurrence of `quote` in `inputText` is negated.
 */
export function areAllOccurrencesNegated(
  inputText: string,
  quote: string
): boolean {
  return classifyAllOccurrencesNegation(inputText, quote) !== "none";
}

const EXCLUDABLE_SCOPE_PATTERN =
  /\b(mobile\s+app|iOS\s+app|Android\s+app|React\s+Native|Flutter\s+app|admin\s+panel|admin\s+dashboard|client\s+portal|analytics\s+dashboard|dashboard|website|web\s+app|landing\s+page|e-?commerce(?:\s+store)?|online\s+store|shopping\s+cart|Stripe|PayPal|Razorpay|checkout|payments?|subscriptions?|booking\s+(?:system|form)|gallery|contact\s+form|login|authentication|sign-?up|SSO|OAuth|user\s+accounts?|blog|CMS|WordPress|Shopify|AI\s+chatbot|LLM)\b/gi;

/**
 * Extracts explicit feature/deliverable phrases that appear only under definite
 * negation so brief warnings can report what the client explicitly ruled out.
 */
export function extractNegatedExclusions(inputText: string): string[] {
  const excluded: string[] = [];
  for (const m of inputText.matchAll(EXCLUDABLE_SCOPE_PATTERN)) {
    const term = m[0];
    const idx = m.index ?? -1;
    if (!term || idx < 0) continue;
    if (
      classifyNegationInClause(inputText, idx, term.length) === "definite" &&
      classifyAllOccurrencesNegation(inputText, term) === "definite"
    ) {
      if (!excluded.some((e) => e.toLowerCase() === term.toLowerCase())) {
        excluded.push(term);
      }
    }
  }
  return excluded;
}
