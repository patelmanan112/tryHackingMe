import type { ContradictionFlag } from "../../shared/schema.js";
import { isMatchNegatedInClause } from "../validation/negation.js";

function findFirstExactMatch(input: string, regex: RegExp): string | null {
  const match = input.match(regex);
  const quote = match?.[0];
  if (quote && input.includes(quote)) {
    return quote;
  }
  return null;
}

function findFirstNonNegatedMatch(input: string, regex: RegExp): string | null {
  const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
  const globalRegex = new RegExp(regex.source, flags);
  for (const m of input.matchAll(globalRegex)) {
    const quote = m[0];
    const idx = m.index ?? -1;
    if (
      quote &&
      idx >= 0 &&
      input.includes(quote) &&
      !isMatchNegatedInClause(input, idx, quote.length)
    ) {
      return quote;
    }
  }
  return null;
}

function findAllExactMatches(input: string, regex: RegExp): string[] {
  const flags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
  const globalRegex = new RegExp(regex.source, flags);
  const matches: string[] = [];
  for (const m of input.matchAll(globalRegex)) {
    const q = m[0];
    if (q && input.includes(q) && !matches.includes(q)) {
      matches.push(q);
    }
  }
  return matches;
}

/**
 * Deterministically detects cross-message and single-request constraint clashes
 * (rush timelines vs. complex engineering, micro-budgets vs. custom platforms,
 * "static/simple" framing vs. stateful backends, and multi-turn reversals).
 * Every returned quote is guaranteed to appear verbatim in `inputText`.
 */
export function detectDeterministicContradictions(
  inputText: string
): ContradictionFlag[] {
  const flags: ContradictionFlag[] = [];

  const rushQuote = findFirstExactMatch(
    inputText,
    /\b(ASAP|next\s+week|this\s+week|this\s+weekend|within\s+(?:a\s+)?(?:few\s+days|week|10\s+days|2\s+weeks|two\s+weeks)|in\s+(?:2|two)\s+weeks|urgent(?:ly)?|by\s+Friday|by\s+Monday)\b/i
  );
  const heavyScopeQuote = findFirstNonNegatedMatch(
    inputText,
    /\b(multi-vendor\s+marketplace|marketplace|HIPAA(?:\s+compliance)?|SOC\s?2|GDPR|two-way\s+(?:ERP|CRM|calendar)?\s*sync|ERP\s+integration|CRM\s+integration|real-time\s+(?:tracking|inventory|sync)|iOS\s+and\s+Android|mobile\s+apps?|custom\s+AI|multi-tenant|role-based\s+(?:access|permissions)|Stripe\s+Connect|escrow)\b/i
  );

  if (rushQuote && heavyScopeQuote) {
    flags.push({
      id: `contra_${flags.length + 1}`,
      title: "Aggressive timeline conflicts with complex engineering scope",
      severity: "critical",
      category: "Timeline vs. Scope",
      explanation: `The client asks for "${rushQuote}" delivery while simultaneously requiring "${heavyScopeQuote}", which typically needs dedicated integration, QA, and compliance time.`,
      quotes: [rushQuote, heavyScopeQuote],
      recommendation:
        "Split delivery into a Phase 1 MVP launch vs. Phase 2 integrations, or extend the target launch date before locking a fixed-price quote.",
      origin: "extracted",
    });
  }

  const lowBudgetQuote = findFirstExactMatch(
    inputText,
    /\b(cheap|affordable|tight\s+budget|low\s+budget|minimal\s+(?:budget|cost)|shoestring|under\s+\$?\s?(?:500|800|1,?000|1,?500|2,?000))\b/i
  );
  const costlyFeatureQuote = findFirstNonNegatedMatch(
    inputText,
    /\b(multi-vendor|marketplace|iOS\s+and\s+Android|native\s+mobile|two-way\s+sync|ERP|CRM|HIPAA|SOC\s?2|custom\s+AI|Stripe\s+(?:checkout|Connect|billing)|booking\s+system|admin\s+dashboard|authentication)\b/i
  );

  if (lowBudgetQuote && costlyFeatureQuote) {
    flags.push({
      id: `contra_${flags.length + 1}`,
      title: "Constrained budget expectation vs. custom stateful features",
      severity: "high",
      category: "Budget vs. Architecture",
      explanation: `Budget framing ("${lowBudgetQuote}") clashes with building and testing "${costlyFeatureQuote}" from scratch.`,
      quotes: [lowBudgetQuote, costlyFeatureQuote],
      recommendation:
        "Establish a concrete numeric ceiling early and propose managed SaaS tools (e.g. Stripe Checkout Links, Shopify, Cal.com) instead of bespoke infrastructure.",
      origin: "extracted",
    });
  }

  const simpleFramingQuote = findFirstExactMatch(
    inputText,
    /\b(simple\s+(?:website|site|brochure|page)|static\s+(?:website|site)|no\s+backend|just\s+a\s+landing\s+page|basic\s+website)\b/i
  );
  const dynamicFeatureQuote = findFirstNonNegatedMatch(
    inputText,
    /\b(user\s+accounts?|login|member\s+portal|admin\s+dashboard|Stripe\s+checkout|online\s+payments?|booking\s+(?:form|system)|database|real-time|inventory\s+(?:management|sync)|patient\s+reminders)\b/i
  );

  if (simpleFramingQuote && dynamicFeatureQuote) {
    flags.push({
      id: `contra_${flags.length + 1}`,
      title: '"Simple / static" framing contradicts dynamic backend workflows',
      severity: "high",
      category: "Architecture Mismatch",
      explanation: `The request frames the project as "${simpleFramingQuote}" yet includes stateful backend workflows ("${dynamicFeatureQuote}").`,
      quotes: [simpleFramingQuote, dynamicFeatureQuote],
      recommendation:
        "Clarify that user state, security, and server persistence require backend architecture rather than static-site pricing.",
      origin: "extracted",
    });
  }

  const forkQuote = findFirstExactMatch(
    inputText,
    /\b(?:WordPress|React|Next\.?js|Shopify|Webflow|iOS|Android)\s+or\s+(?:React|Next\.?js|WordPress|custom|Webflow|Android|both)\b/i
  );
  if (forkQuote && rushQuote) {
    flags.push({
      id: `contra_${flags.length + 1}`,
      title: "Unresolved platform choice paired with urgent launch window",
      severity: "medium",
      category: "Tech Stack vs. Timeline",
      explanation: `The platform direction ("${forkQuote}") is still undecided while targeting "${rushQuote}" delivery.`,
      quotes: [forkQuote, rushQuote],
      recommendation:
        "Recommend one default stack aligned with the deadline and lock platform approval before kickoff.",
      origin: "extracted",
    });
  }

  // Detect conflicting timeline statements across a multi-message thread
  const timelineMentions = findAllExactMatches(
    inputText,
    /\b(ASAP|next\s+week|in\s+(?:\d+|one|two|three)\s+(?:days?|weeks?|months?)|within\s+(?:the\s+next\s+)?(?:\d+|one|two|three)\s+(?:days?|weeks?|months?)|by\s+(?:Friday|Monday|end\s+of\s+(?:the\s+)?(?:week|month))|no\s+rush|flexible\s+timeline)\b/i
  );
  if (timelineMentions.length >= 2) {
    const first = timelineMentions[0]!;
    const last = timelineMentions[timelineMentions.length - 1]!;
    const firstLower = first.toLowerCase();
    const lastLower = last.toLowerCase();
    const hasSpeedShift =
      ((firstLower.includes("month") || firstLower.includes("flexible") || firstLower.includes("no rush")) &&
        (lastLower.includes("week") || lastLower.includes("asap") || lastLower.includes("day") || lastLower.includes("friday"))) ||
      ((lastLower.includes("month") || lastLower.includes("flexible") || lastLower.includes("no rush")) &&
        (firstLower.includes("week") || firstLower.includes("asap") || firstLower.includes("day")));

    if (hasSpeedShift && !flags.some((f) => f.quotes.includes(first) && f.quotes.includes(last))) {
      flags.push({
        id: `contra_${flags.length + 1}`,
        title: "Conflicting timeline targets across client messages",
        severity: "critical",
        category: "Cross-Message Reversal",
        explanation: `Earlier wording specifies "${first}", whereas another passage changes the target to "${last}".`,
        quotes: [first, last],
        recommendation:
          "Confirm in writing which deadline supersedes the other and document timeline impact on scope.",
        origin: "extracted",
      });
    }
  }

  // Detect payment / pricing model flip across messages
  const freeNoPayQuote = findFirstExactMatch(
    inputText,
    /\b(no\s+payments?|free\s+(?:for\s+users|tool|site)|without\s+payments?|in-person\s+only)\b/i
  );
  const onlinePayQuote = findFirstNonNegatedMatch(
    inputText,
    /\b(Stripe|PayPal|online\s+checkout|subscriptions?|credit\s+card\s+payments?|paid\s+tiers?)\b/i
  );
  if (freeNoPayQuote && onlinePayQuote) {
    flags.push({
      id: `contra_${flags.length + 1}`,
      title: "Conflicting payment requirement across request details",
      severity: "high",
      category: "Payments Contradiction",
      explanation: `One statement calls for "${freeNoPayQuote}", while another requires "${onlinePayQuote}".`,
      quotes: [freeNoPayQuote, onlinePayQuote],
      recommendation:
        "Confirm whether online payment collection is required for v1 or deferred to a later release.",
      origin: "extracted",
    });
  }

  return flags;
}
