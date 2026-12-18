import { describe, expect, it } from "vitest";
import { getProviderPublicInfo } from "../shared/providerInfo.js";
import type { AnalyzedBrief } from "../shared/schema.js";
import {
  appendFollowUpToEntry,
  composeProjectThreadText,
  createProjectHistoryEntry,
} from "../client/src/utils/projectHistory.js";

function makeAnalyzedBrief(overrides: Partial<AnalyzedBrief> = {}): AnalyzedBrief {
  return {
    projectTitle: "Website with Gallery",
    summary: "Initial summary.",
    findings: [
      {
        id: "f1",
        category: "Deliverable",
        status: "CONFIRMED",
        quotes: ["website"],
        explanation: "Website confirmed.",
        origin: "extracted",
      },
      {
        id: "f2",
        category: "Timeline",
        status: "UNCLEAR",
        quotes: ["ASAP"],
        explanation: "No exact date.",
        question: "What is the exact launch date?",
        origin: "extracted",
      },
    ],
    checklist: [
      {
        id: "c1",
        title: "Build website",
        findingIds: ["f1"],
        origin: "extracted",
        completed: false,
      },
    ],
    questions: [
      {
        id: "q1",
        rank: 1,
        question: "What is the exact launch date?",
        blockerLevel: "critical",
        rationale: "Blocks schedule.",
        findingId: "f2",
        origin: "extracted",
      },
    ],
    upcomingQuestions: [],
    manualVerifications: [],
    contradictions: [],
    sourceType: "text",
    isDraft: true,
    requiresManualReview: true,
    warnings: [],
    provider: getProviderPublicInfo("mock"),
    ...overrides,
  };
}

describe("Project History & Follow-Up Thread", () => {
  it("preserves single-message text verbatim and formats multi-message threads cleanly", () => {
    expect(
      composeProjectThreadText([
        { label: "Initial Request", text: "Build a website with a gallery ASAP." },
      ])
    ).toBe("Build a website with a gallery ASAP.");

    const multi = composeProjectThreadText([
      { label: "Initial Request", text: "Build a website with a gallery ASAP." },
      { label: "Follow-up #1", text: "Target launch is 2026-12-20." },
    ]);
    expect(multi).toContain("[Initial Request]");
    expect(multi).toContain("[Follow-up #1]");
    expect(multi).toContain("Target launch is 2026-12-20.");
  });

  it("creates an entry and preserves user-planned milestones, exclusions, and custom items on follow-up", () => {
    const initial = createProjectHistoryEntry({
      id: "proj_1",
      submittedText: "Build a website with a gallery ASAP.",
      rawMessageText: "Build a website with a gallery ASAP.",
      validated: makeAnalyzedBrief(),
      nowIso: "2026-12-12T10:00:00.000Z",
    });

    // Simulate user editing title and adding planning items
    initial.brief.projectTitle = "Acme Gallery Website";
    initial.brief.titleEditedByUser = true;
    initial.brief.milestones.push({
      id: "ms_1",
      phase: "Phase 1",
      deliverables: "Wireframes & gallery layout",
      estimate: "2 days",
      origin: "user",
    });
    initial.brief.exclusions.push({
      id: "ex_1",
      label: "Stock photography fees",
      rationale: "Client supplies images.",
      origin: "user",
    });
    initial.brief.checklist.push({
      id: "uc_1",
      title: "Check image compression budget",
      findingIds: [],
      origin: "user",
      completed: true,
    });

    const followUpBrief = makeAnalyzedBrief({
      summary: "Launch date confirmed as 2026-12-20.",
      findings: [
        {
          id: "f1",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["website"],
          explanation: "Website confirmed.",
          origin: "extracted",
        },
        {
          id: "f2",
          category: "Timeline",
          status: "CONFIRMED",
          quotes: ["2026-12-20"],
          explanation: "Exact launch date provided.",
          origin: "extracted",
        },
      ],
    });

    const updated = appendFollowUpToEntry({
      entry: initial,
      newMessageText: "Target launch is 2026-12-20.",
      newMessageSourceType: "text",
      combinedSubmittedText:
        "[Initial Request]\nBuild a website with a gallery ASAP.\n\n[Follow-up #1]\nTarget launch is 2026-12-20.",
      validated: followUpBrief,
      nowIso: "2026-12-12T10:05:00.000Z",
    });

    expect(updated.messages).toHaveLength(2);
    expect(updated.messages[1]?.confirmedCount).toBe(2);
    expect(updated.brief.projectTitle).toBe("Acme Gallery Website");
    expect(updated.brief.titleEditedByUser).toBe(true);
    expect(updated.brief.milestones).toHaveLength(1);
    expect(updated.brief.exclusions).toHaveLength(1);
    expect(updated.brief.checklist.some((c) => c.id === "uc_1" && c.completed)).toBe(
      true
    );
  });

  it("Bug 3: preserves answeredQuestions, user-edited summary/questions, completed checkboxes, and client-confirmed answers across follow-ups even when finding IDs shift", () => {
    const initial = createProjectHistoryEntry({
      id: "proj_follow",
      submittedText: "Build a website ASAP.",
      rawMessageText: "Build a website ASAP.",
      validated: makeAnalyzedBrief(),
      nowIso: "2026-12-12T10:00:00.000Z",
    });

    // User edits summary, edits a question, checks off an extracted checklist item,
    // and applies a client-confirmed clarification (origin: "user", status: "CONFIRMED")
    initial.brief.summary = "Custom edited summary by user.";
    initial.brief.summaryEditedByUser = true;
    initial.brief.questions[0] = {
      ...initial.brief.questions[0]!,
      question: "Custom edited blocker question?",
      origin: "user",
    };
    initial.brief.checklist[0] = {
      ...initial.brief.checklist[0]!,
      completed: true,
    };
    initial.brief.findings.push({
      id: "f_client_budget",
      category: "Budget",
      status: "CONFIRMED",
      quotes: ["$4,500 USD fixed"],
      explanation: "Client clarified budget: $4,500 USD fixed.",
      origin: "user",
    });
    initial.brief.answeredQuestions = [
      {
        id: "ans_1",
        question: "What is your budget?",
        answer: "$4,500 USD fixed",
        answeredAt: "2026-12-12T10:03:00.000Z",
        findingId: "f_client_budget",
      },
    ];

    // Re-analysis returns DIFFERENT IDs ("f9", "f10", "c99", "q99") and drops user edits in raw response
    const reanalyzed = makeAnalyzedBrief({
      summary: "Auto-generated summary that should not overwrite user edit.",
      findings: [
        {
          id: "f9",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["website"],
          explanation: "Website confirmed.",
          origin: "extracted",
        },
        {
          id: "f10",
          category: "Budget",
          status: "MISSING",
          quotes: [],
          explanation: "No budget mentioned.",
          question: "What target budget range have you allocated?",
          origin: "extracted",
        },
      ],
      checklist: [
        {
          id: "c99",
          title: "Build website",
          findingIds: ["f9"],
          origin: "extracted",
          completed: false,
        },
      ],
      questions: [
        {
          id: "q99",
          rank: 1,
          question: "Default extracted question?",
          blockerLevel: "high",
          rationale: "Schedule",
          findingId: "f10",
          origin: "extracted",
        },
      ],
    });

    const updated = appendFollowUpToEntry({
      entry: initial,
      newMessageText: "Thanks",
      newMessageSourceType: "text",
      combinedSubmittedText:
        "[Initial Request]\nBuild a website ASAP.\n\n[Follow-up #1]\nThanks",
      validated: reanalyzed,
    });

    expect(updated.brief.answeredQuestions).toHaveLength(1);
    expect(updated.brief.answeredQuestions?.[0]?.answer).toBe("$4,500 USD fixed");
    expect(updated.brief.summary).toBe("Custom edited summary by user.");
    expect(updated.brief.summaryEditedByUser).toBe(true);
    expect(
      updated.brief.questions.some(
        (q) => q.question === "Custom edited blocker question?" && q.origin === "user"
      )
    ).toBe(true);
    // Completed state on "Build website" must persist even though checklist ID changed c1 -> c99
    expect(
      updated.brief.checklist.find((c) => c.title === "Build website")?.completed
    ).toBe(true);
    // Client-confirmed Budget answer must stay CONFIRMED even though f_client_budget != f10
    const budgetFinding = updated.brief.findings.find(
      (f) => f.category === "Budget" && f.quotes.includes("$4,500 USD fixed")
    );
    expect(budgetFinding?.status).toBe("CONFIRMED");
  });

  it("preserves sourceType as audio after a text follow-up is added to an audio project", () => {
    const audioInitial = createProjectHistoryEntry({
      id: "proj_audio",
      submittedText: "We need a 24-7 motorcycle repair website.",
      rawMessageText: "We need a 24-7 motorcycle repair website.",
      validated: makeAnalyzedBrief({ sourceType: "audio" }),
      nowIso: "2026-12-18T03:00:00.000Z",
    });

    const textFollowUpAnalysis = makeAnalyzedBrief({ sourceType: "text" });
    const updated = appendFollowUpToEntry({
      entry: audioInitial,
      newMessageText: "Launch date is July 1.",
      newMessageSourceType: "text",
      combinedSubmittedText:
        "[Initial Call Transcript]\nWe need a 24-7 motorcycle repair website.\n\n[Follow-up #1]\nLaunch date is July 1.",
      validated: textFollowUpAnalysis,
    });

    expect(updated.brief.sourceType).toBe("audio");
    expect(updated.messages).toHaveLength(2);
  });

  it("preserves pendingAnswerReviews and past decisions across follow-up re-analyses even when finding IDs change, without auto-dropping unreviewed questions", () => {
    const initial = createProjectHistoryEntry({
      id: "proj_review_persist",
      submittedText: "Build a website ASAP.",
      rawMessageText: "Build a website ASAP.",
      validated: makeAnalyzedBrief(),
      nowIso: "2026-12-18T03:00:00.000Z",
    });

    initial.brief.pendingAnswerReviews = [
      {
        id: "rev_pending_1",
        replyId: "rep_1",
        questionId: "q1",
        findingId: "f2",
        findingCategory: "Timeline",
        question: "What is the exact launch date?",
        clientAnswer: "Mid-March ideally",
        clientName: "Taylor",
        respondedAt: "2026-12-18T03:05:00.000Z",
        suggestedKind: "unsure",
        status: "pending",
      },
      {
        id: "rev_decided_1",
        replyId: "rep_0",
        questionId: "q_budget",
        findingId: "f_old_budget",
        findingCategory: "Budget",
        question: "What is your target budget?",
        clientAnswer: "No more than $5,000",
        respondedAt: "2026-12-18T03:01:00.000Z",
        suggestedKind: "confirmed",
        status: "decided",
        decision: "confirm",
        decidedAt: "2026-12-18T03:02:00.000Z",
      },
    ];

    // Re-analysis emits new finding ID f_timeline_new & f_budget_new
    const reanalyzed = makeAnalyzedBrief({
      findings: [
        {
          id: "f_web_new",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["website"],
          explanation: "Website confirmed.",
          origin: "extracted",
        },
        {
          id: "f_timeline_new",
          category: "Timeline",
          status: "UNCLEAR",
          quotes: ["ASAP"],
          explanation: "No exact date.",
          question: "What is the exact launch date?",
          origin: "extracted",
        },
      ],
      questions: [
        {
          id: "q_new_1",
          rank: 1,
          question: "What is the exact launch date?",
          blockerLevel: "critical",
          rationale: "Blocks schedule.",
          findingId: "f_timeline_new",
          origin: "extracted",
        },
      ],
    });

    const updated = appendFollowUpToEntry({
      entry: initial,
      newMessageText: "Also make the header sticky.",
      newMessageSourceType: "text",
      combinedSubmittedText:
        "[Initial Request]\nBuild a website ASAP.\n\n[Follow-up #1]\nAlso make the header sticky.",
      validated: reanalyzed,
    });

    expect(updated.brief.pendingAnswerReviews).toHaveLength(2);
    const preservedPending = updated.brief.pendingAnswerReviews?.find(
      (r) => r.id === "rev_pending_1"
    );
    expect(preservedPending?.status).toBe("pending");
    expect(preservedPending?.question).toBe("What is the exact launch date?");
    // Remapped to new finding ID by question text when f2 vanished
    expect(preservedPending?.findingId).toBe("f_timeline_new");

    const preservedDecided = updated.brief.pendingAnswerReviews?.find(
      (r) => r.id === "rev_decided_1"
    );
    expect(preservedDecided?.status).toBe("decided");
    expect(preservedDecided?.decision).toBe("confirm");

    // Because "Mid-March ideally" has NOT been human-decided yet, the open question must NOT be dropped
    expect(
      updated.brief.questions.some((q) => q.question === "What is the exact launch date?")
    ).toBe(true);
  });

  it("never sends pending clarification answers to the analyzer during follow-up, keeping Stripe unconfirmed until human decision", async () => {
    const { analyzeClientRequest } = await import("../server/services/analyzeService.js");
    const { MockLlmAdapter } = await import("../server/adapters/mockAdapter.js");
    const {
      applyClarificationDecisionToBrief,
      queueClarificationReplyToBrief,
    } = await import("../client/src/utils/clarificationLink.js");

    const adapter = new MockLlmAdapter();
    const initial = await analyzeClientRequest("We need an online store", adapter);
    const entry = createProjectHistoryEntry({
      id: "proj_stripe_pending",
      submittedText: "We need an online store",
      rawMessageText: "We need an online store",
      validated: initial,
      nowIso: "2026-12-18T04:00:00.000Z",
    });

    const { nextBrief: queuedBrief, replyMessageText } = queueClarificationReplyToBrief({
      prevBrief: entry.brief,
      reply: {
        v: 1,
        replyId: "rep_stripe_pending",
        projectTitle: entry.brief.projectTitle,
        respondedAt: "2026-12-18T04:01:00.000Z",
        answers: [
          {
            questionId: entry.brief.questions[0]?.id ?? "q1",
            findingId: entry.brief.questions[0]?.findingId,
            question: entry.brief.questions[0]?.question ?? "Which payment gateway?",
            answer: "Maybe Stripe, I need to ask my partner first",
          },
        ],
      },
    });

    // Queued message stays in UI thread messages for display
    const messagesWithPending = [
      ...entry.messages,
      {
        id: "msg_2",
        label: "Client Clarification (Pending Review)",
        sourceType: "text" as const,
        text: replyMessageText,
        timestamp: "2026-12-18T04:01:00.000Z",
        confirmedCount: 1,
        unclearCount: 1,
        missingCount: 1,
      },
      {
        id: "msg_3",
        label: "Follow-up #2",
        sourceType: "text" as const,
        text: "Thanks",
        timestamp: "2026-12-18T04:02:00.000Z",
        confirmedCount: 1,
        unclearCount: 1,
        missingCount: 1,
      },
    ];

    const combinedBeforeDecision = composeProjectThreadText(
      messagesWithPending,
      queuedBrief.pendingAnswerReviews
    );
    expect(combinedBeforeDecision.toLowerCase()).not.toContain("stripe");
    expect(combinedBeforeDecision).toContain("We need an online store");
    expect(combinedBeforeDecision).toContain("Thanks");

    const reanalyzed = await analyzeClientRequest(combinedBeforeDecision, adapter);
    const updated = appendFollowUpToEntry({
      entry: {
        ...entry,
        messages: messagesWithPending.slice(0, 2),
        brief: queuedBrief,
      },
      newMessageText: "Thanks",
      newMessageSourceType: "text",
      combinedSubmittedText: combinedBeforeDecision,
      validated: reanalyzed,
    });

    // Stripe must NOT be CONFIRMED and "Integrate Stripe" must NOT be in checklist
    expect(
      updated.brief.findings.some(
        (f) =>
          f.status === "CONFIRMED" &&
          f.quotes.some((q) => q.toLowerCase().includes("stripe"))
      )
    ).toBe(false);
    expect(
      updated.brief.checklist.some((c) => /integrate stripe/i.test(c.title))
    ).toBe(false);
    // Pending reply still preserved in UI messages list
    expect(
      updated.messages.some((m) => m.label === "Client Clarification (Pending Review)")
    ).toBe(true);

    // Only AFTER a human clicks Confirm / Keep open does decided text enter composed analyzer text
    const pendingId = updated.brief.pendingAnswerReviews![0]!.id;
    const { nextBrief: confirmedAfterReview } = applyClarificationDecisionToBrief({
      prevBrief: updated.brief,
      reviewItemId: pendingId,
      decision: "confirm",
      confirmedWording: "Use Stripe Checkout",
    });
    const combinedAfterConfirm = composeProjectThreadText(
      updated.messages,
      confirmedAfterReview.pendingAnswerReviews
    );
    expect(combinedAfterConfirm).toContain("Use Stripe Checkout");
    expect(combinedAfterConfirm).not.toContain("Maybe Stripe, I need to ask my partner first");
  });

  it("preserves lockedScope and changeRequests log across follow-up re-analyses", () => {
    const initial = createProjectHistoryEntry({
      id: "proj_lock_followup",
      submittedText: "Build a website with a gallery.",
      rawMessageText: "Build a website with a gallery.",
      validated: makeAnalyzedBrief(),
      nowIso: "2026-12-18T10:00:00.000Z",
    });

    initial.brief.lockedScope = {
      lockedAt: "2026-12-18T10:05:00.000Z",
      confirmedFindings: [
        { id: "f1", category: "Deliverable", quotes: ["website"] },
      ],
      checklistTitles: ["Build website"],
      exclusions: [],
    };
    initial.brief.changeRequests = [
      {
        id: "cr_1",
        detectedAt: "2026-12-18T10:10:00.000Z",
        decidedAt: "2026-12-18T10:11:00.000Z",
        clientMessage: "Can you also add a blog?",
        clientWords: "Can you also add a blog?",
        clientQuote: "blog",
        category: "Feature",
        verdict: "NEW_REQUEST",
        decision: "accepted",
        lockedAt: "2026-12-18T10:05:00.000Z",
        checklistTitle: "Add blog",
      },
    ];

    const reanalyzed = makeAnalyzedBrief({
      findings: [
        {
          id: "f999",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["website"],
          explanation: "Website confirmed.",
          origin: "extracted",
        },
      ],
    });

    const updated = appendFollowUpToEntry({
      entry: initial,
      newMessageText: "Timeline is August 1.",
      newMessageSourceType: "text",
      combinedSubmittedText:
        "[Initial Request]\nBuild a website with a gallery.\n\n[Follow-up #1]\nTimeline is August 1.",
      validated: reanalyzed,
    });

    expect(updated.brief.lockedScope?.lockedAt).toBe("2026-12-18T10:05:00.000Z");
    expect(updated.brief.lockedScope?.confirmedFindings[0]?.quotes).toEqual(["website"]);
    expect(updated.brief.changeRequests).toHaveLength(1);
    expect(updated.brief.changeRequests?.[0]?.clientQuote).toBe("blog");
  });
});
