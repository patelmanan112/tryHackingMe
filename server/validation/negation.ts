const NEGATION_TRIGGER_REGEX =
  /\b(?:no|not|without|don'?t\s+need|do\s+not\s+need|doesn'?t\s+need|does\s+not\s+need|don'?t\s+want|do\s+not\s+want|doesn'?t\s+want|does\s+not\s+want)\b(?!\s+only\b)/i;

const CLAUSE_SPLIT_REGEX = /[.;!?\n,]/;
const AFFIRMATIVE_PIVOT_REGEX = /\b(?:but(?:\s+also)?|however|just|instead)\b/gi;

/**
 * Checks whether a match at `matchStartIndex` in `inputText` falls under a
 * negation trigger within the same local clause.
 * Preserves affirmative "not only X but also Y" idioms as non-negated.
 */
export function isMatchNegatedInClause(
  inputText: string,
  matchStartIndex: number
): boolean {
  if (matchStartIndex <= 0) return false;

  const before = inputText.slice(0, matchStartIndex);
  // Find the nearest sentence/comma delimiter before the match
  let clauseStart = 0;
  for (let i = before.length - 1; i >= 0; i--) {
    if (CLAUSE_SPLIT_REGEX.test(before[i]!)) {
      clauseStart = i + 1;
      break;
    }
  }

  let clausePrefix = before.slice(clauseStart);

  // If the clause pivots with "but", "however", "just", or "instead", evaluate only after the pivot
  let lastPivotEnd = 0;
  for (const pivot of clausePrefix.matchAll(AFFIRMATIVE_PIVOT_REGEX)) {
    const end = (pivot.index ?? 0) + pivot[0].length;
    if (end > lastPivotEnd) lastPivotEnd = end;
  }
  if (lastPivotEnd > 0) {
    clausePrefix = clausePrefix.slice(lastPivotEnd);
  }

  return NEGATION_TRIGGER_REGEX.test(clausePrefix);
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
    if (!isMatchNegatedInClause(inputText, idx)) {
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
      isMatchNegatedInClause(inputText, idx) &&
      areAllOccurrencesNegated(inputText, term)
    ) {
      if (!excluded.some((e) => e.toLowerCase() === term.toLowerCase())) {
        excluded.push(term);
      }
    }
  }
  return excluded;
}
