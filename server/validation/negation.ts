const NEGATION_TRIGGER_REGEX =
  /\b(?:no|not|without|never|neither|nor|don't\s+need|do\s+not\s+need|doesn't\s+need|does\s+not\s+need|don't\s+want|do\s+not\s+want|doesn't\s+want|does\s+not\s+want|don't\s+require|do\s+not\s+require|won't\s+need|will\s+not\s+need)\b(?!\s+only\b)/i;

const SENTENCE_SPLIT_REGEX = /[.;!?\n]/;

// Pivots that end an earlier negative scope and open an affirmative clause
const AFFIRMATIVE_PIVOT_REGEX =
  /\b(?:but(?:\s+also)?|however|instead|just)\b|(?:,|;)\s*only\b|\b(?:and|yet)\s+(?:we\s+|i\s+|they\s+|you\s+)?(?:also\s+)?(?:need|want|require|must\s+have|would\s+like|add|build|include)\b|(?:,|;)\s*(?:we\s+|i\s+|they\s+)?(?:need|want|require|must\s+have|would\s+like|add|build)\b/gi;

// Completed post-item negative predicate followed by a clause conjunction ("Stripe is not needed and ...")
const FINISHED_POST_NEG_AND_REGEX =
  /\b(?:needed|required|wanted|necessary|included)\s+(?:and|yet)\b/gi;

const POST_NEGATION_IMMEDIATE_RE =
  /^(?:\s+[A-Za-z0-9-]{1,20}){0,2}\s+(?:(?:is|are|was|were)\s+(?:actually\s+|currently\s+)?(?:not|no\s+longer)\s+(?:needed|required|wanted|necessary|included)|(?:isn't|aren't|ain't|won't\s+be|will\s+not\s+be)\s+(?:needed|required|wanted|necessary|included))\b/i;

const POST_NEGATION_COMPOUND_RE =
  /^(?:\s+(?:and|or)\s+[A-Za-z0-9-]+(?:\s+[A-Za-z0-9-]+)?)\s+(?:are\s+(?:not|no\s+longer)|aren't|won't\s+be|will\s+not\s+be)\s+(?:needed|required|wanted|necessary|included)\b/i;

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

function hasPostItemNegation(normalizedText: string, afterIndex: number): boolean {
  if (afterIndex >= normalizedText.length) return false;
  const fragment =
    normalizedText.slice(afterIndex).split(/[.;!?\n,]|(?:\b(?:but|however)\b)/i)[0] ??
    "";
  return (
    POST_NEGATION_IMMEDIATE_RE.test(fragment) ||
    POST_NEGATION_COMPOUND_RE.test(fragment)
  );
}

/**
 * Checks whether a match at `matchStartIndex` in `inputText` falls under a
 * negation trigger within the same clause (supporting comma/"or" lists, curly
 * apostrophes, and post-item negations like "Stripe is not needed"), while
 * respecting affirmative pivots ("but add", ", only", "and need", "not only X but also Y").
 */
export function isMatchNegatedInClause(
  inputText: string,
  matchStartIndex: number,
  matchLength = 0
): boolean {
  const normalized = normalizeApostrophes(inputText);

  if (matchStartIndex > 0) {
    const before = normalized.slice(0, matchStartIndex);
    let clauseStart = 0;
    for (let i = before.length - 1; i >= 0; i--) {
      if (SENTENCE_SPLIT_REGEX.test(before[i]!)) {
        clauseStart = i + 1;
        break;
      }
    }

    let clausePrefix = before.slice(clauseStart);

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
      return true;
    }
  }

  const afterStart =
    matchLength > 0
      ? matchStartIndex + matchLength
      : advancePastTokenIfNoLength(normalized, matchStartIndex);
  return hasPostItemNegation(normalized, afterStart);
}

/**
 * Checks whether every exact occurrence of `quote` in `inputText` is negated.
 */
export function areAllOccurrencesNegated(
  inputText: string,
  quote: string
): boolean {
  if (!quote) return false;
  let searchFrom = 0;
  let foundAny = false;
  let allNegated = true;

  while (searchFrom < inputText.length) {
    const idx = inputText.indexOf(quote, searchFrom);
    if (idx === -1) break;
    foundAny = true;
    if (!isMatchNegatedInClause(inputText, idx, quote.length)) {
      allNegated = false;
      break;
    }
    searchFrom = idx + quote.length;
  }

  return foundAny && allNegated;
}

const EXCLUDABLE_SCOPE_PATTERN =
  /\b(mobile\s+app|iOS\s+app|Android\s+app|React\s+Native|Flutter\s+app|admin\s+panel|admin\s+dashboard|client\s+portal|analytics\s+dashboard|dashboard|website|web\s+app|landing\s+page|e-?commerce(?:\s+store)?|online\s+store|shopping\s+cart|Stripe|PayPal|Razorpay|checkout|payments?|subscriptions?|booking\s+(?:system|form)|gallery|contact\s+form|login|authentication|sign-?up|SSO|OAuth|user\s+accounts?|blog|CMS|WordPress|Shopify|AI\s+chatbot|LLM)\b/gi;

/**
 * Extracts explicit feature/deliverable phrases that appear only in negated clauses
 * so brief warnings can report what the client explicitly ruled out.
 */
export function extractNegatedExclusions(inputText: string): string[] {
  const excluded: string[] = [];
  for (const m of inputText.matchAll(EXCLUDABLE_SCOPE_PATTERN)) {
    const term = m[0];
    const idx = m.index ?? -1;
    if (!term || idx < 0) continue;
    if (
      isMatchNegatedInClause(inputText, idx, term.length) &&
      areAllOccurrencesNegated(inputText, term)
    ) {
      if (!excluded.some((e) => e.toLowerCase() === term.toLowerCase())) {
        excluded.push(term);
      }
    }
  }
  return excluded;
}
