import { describe, expect, it } from "vitest";
import { getProviderPublicInfo } from "../shared/providerInfo.js";
import {
  applyClarificationDecisionToBrief,
  buildClarifyStatusMessages,
  canSyncReplyInCurrentBrowser,
  classifyClarificationAnswer,
  decodeClarificationSnapshot,
  encodeClarificationReplyBlock,
  encodeClarificationReplyToken,
  encodeClarificationSnapshot,
  parseClarificationReplyFlexible,
  parseClarificationReplyInput,
  queueClarificationReplyToBrief,
  resolveClarifySnapshotState,
} from "../client/src/utils/clarificationLink.js";
import {
  buildShareableClientNotes,
  createConfirmedBriefDocxBlob,
  createConfirmedBriefPdfBlob,
} from "../client/src/utils/exportBriefDocs.js";
import type { EditableBriefState } from "../client/src/utils/formatCopy.js";

function sampleEditableBrief(): EditableBriefState {
  return {
    projectTitle: "24/7 Motorcycle Shop Website",
    titleEditedByUser: false,
    summary: "Website + emergency call button confirmed; launch date & content owner pending.",
    summaryEditedByUser: false,
    sourceType: "text",
    findings: [
      {
        id: "f1",
        category: "Core Deliverable",
        status: "CONFIRMED",
        quotes: ["website"],
        explanation: "Client explicitly requested a motorcycle business website.",
        origin: "extracted",
      },
      {
        id: "f2",
        category: "Timeline",
        status: "UNCLEAR",
        quotes: ["ASAP"],
        explanation: "ASAP does not establish a firm target launch date.",
        question: "What target date replaces ASAP?",
        origin: "extracted",
      },
    ],
    checklist: [
      {
        id: "c1",
        title: "Build motorcycle shop website",
        findingIds: ["f1"],
        origin: "extracted",
        completed: false,
      },
    ],
    questions: [
      {
        id: "q1",
        rank: 1,
        question: "What target date replaces ASAP?",
        blockerLevel: "critical",
        rationale: "Schedule impacts sprint planning.",
        findingId: "f2",
        origin: "extracted",
      },
    ],
    upcomingQuestions: [],
    manualVerifications: [],
    contradictions: [
      {
        id: "contra_1",
        title: "Tight budget vs. custom emergency dispatch",
        severity: "high",
        category: "Budget vs. Architecture",
        explanation: "Tight budget conflicts with custom live dispatch routing.",
        quotes: ["website"],
        recommendation: "Launch Phase 1 booking form first.",
        origin: "extracted",
      },
    ],
    milestones: [],
    exclusions: [],
  };
}

describe("Round 3 Clarification Link, Scope Diff & Client Exports", () => {
  it("encodes and decodes portable Client Clarification Links cleanly", () => {
    const brief = sampleEditableBrief();
    const token = encodeClarificationSnapshot(brief);
    const decoded = decodeClarificationSnapshot(token);

    expect(decoded).not.toBeNull();
    expect(decoded?.projectTitle).toBe(brief.projectTitle);
    expect(decoded?.confirmedPoints).toHaveLength(1);
    expect(decoded?.questions).toHaveLength(1);
    expect(decoded?.questions[0]?.findingId).toBe("f2");
  });

  it("queues structured client reply tokens as pending review without auto-applying, then computes v1 -> v2 scope diff upon human decision", () => {
    const brief = sampleEditableBrief();
    const block = encodeClarificationReplyBlock({
      v: 1,
      replyId: "rep_structured_1",
      projectTitle: brief.projectTitle,
      respondedAt: "2026-12-17T10:00:00.000Z",
      clientName: "Sam Rider",
      answers: [
        {
          questionId: "q1",
          findingId: "f2",
          question: "What target date replaces ASAP?",
          answer: "Launch target is 2027-01-20.",
        },
      ],
      extraNotes: "Assets and logo folder are ready to share today.",
    });

    const parsed = parseClarificationReplyInput(block);
    expect(parsed).not.toBeNull();

    // Fragment URLs (#r=...) must also decode cleanly so tokens never hit HTTP server logs
    const replyToken = encodeClarificationReplyToken({
      v: 1,
      replyId: "rep_structured_1",
      projectTitle: brief.projectTitle,
      respondedAt: "2026-12-17T10:00:00.000Z",
      clientName: "Sam Rider",
      answers: [
        {
          questionId: "q1",
          findingId: "f2",
          question: "What target date replaces ASAP?",
          answer: "Launch target is 2027-01-20.",
        },
      ],
    });
    const parsedFromHash = parseClarificationReplyInput(
      `https://code-cracker.vercel.app/project/proj_demo_1#r=${encodeURIComponent(replyToken)}`
    );
    expect(parsedFromHash?.answers[0]?.answer).toBe("Launch target is 2027-01-20.");

    // Importing must NOT mutate findings, checklist, exclusions, or open questions
    const { nextBrief: queuedBrief, addedCount, replyMessageText } =
      queueClarificationReplyToBrief({
        prevBrief: brief,
        reply: parsed!,
      });

    expect(addedCount).toBe(1);
    expect(queuedBrief.findings).toEqual(brief.findings);
    expect(queuedBrief.checklist).toEqual(brief.checklist);
    expect(queuedBrief.exclusions).toEqual(brief.exclusions);
    expect(queuedBrief.questions).toEqual(brief.questions);
    expect(queuedBrief.answeredQuestions ?? []).toHaveLength(0);
    expect(queuedBrief.pendingAnswerReviews).toHaveLength(1);
    expect(queuedBrief.pendingAnswerReviews?.[0]?.clientName).toBe("Sam Rider");
    expect(queuedBrief.pendingAnswerReviews?.[0]?.suggestedKind).toBe("confirmed");
    expect(replyMessageText).toContain("Launch target is 2027-01-20.");

    // Importing the exact same reply twice must NOT create duplicate pending items
    const duplicateImport = queueClarificationReplyToBrief({
      prevBrief: queuedBrief,
      reply: parsed!,
    });
    expect(duplicateImport.addedCount).toBe(0);
    expect(duplicateImport.nextBrief.pendingAnswerReviews).toHaveLength(1);

    // Human reviews and confirms
    const reviewId = queuedBrief.pendingAnswerReviews![0]!.id;
    const { nextBrief, diff } = applyClarificationDecisionToBrief({
      prevBrief: queuedBrief,
      reviewItemId: reviewId,
      decision: "confirm",
      nowIso: "2026-12-17T10:05:00.000Z",
    });

    expect(diff.decision).toBe("confirm");
    expect(diff.appliedAt).toBe("2026-12-17T10:05:00.000Z");
    expect(diff.beforeClarityPct).toBe(50);
    expect(diff.afterClarityPct).toBe(100);
    expect(diff.resolvedFindings).toHaveLength(1);
    expect(diff.resolvedFindings[0]?.previousStatus).toBe("UNCLEAR");
    expect(diff.resolvedFindings[0]?.newStatus).toBe("CONFIRMED");
    expect(diff.clearedQuestionCount).toBe(1);
    expect(nextBrief.questions).toHaveLength(0);
    expect(nextBrief.answeredQuestions).toHaveLength(1);
    expect(nextBrief.answeredQuestions?.[0]?.answer).toBe("Launch target is 2027-01-20.");
    expect(nextBrief.answeredQuestions?.[0]?.clientMessage).toContain("Assets and logo");
    expect(nextBrief.checklist.length).toBeGreaterThan(brief.checklist.length);
  });

  it("generates shareable client notes, a valid Word .docx blob, and a valid .pdf blob", async () => {
    const brief = sampleEditableBrief();
    const notes = buildShareableClientNotes(brief);
    expect(notes).toContain("CONFIRMED POINTS FROM YOUR REQUEST");
    expect(notes).toContain("Core Deliverable");
    expect(notes).toContain("QUICK QUESTIONS BEFORE FINAL QUOTE");

    const meta = { provider: getProviderPublicInfo("mock") };
    const docxBlob = await createConfirmedBriefDocxBlob(brief, meta);
    expect(docxBlob.size).toBeGreaterThan(1000);

    const pdfBlob = await createConfirmedBriefPdfBlob(brief, meta);
    expect(pdfBlob.size).toBeGreaterThan(500);
    const pdfHeader = await pdfBlob.slice(0, 5).text();
    expect(pdfHeader).toBe("%PDF-");
  }, 15000);

  it("parses plain line-by-line client answers without requiring tokens", () => {
    const brief = sampleEditableBrief();
    const parsed = parseClarificationReplyFlexible(
      "1. Launch on 2027-02-01",
      brief.questions,
      brief.projectTitle
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.answers[0]?.questionId).toBe("q1");
    expect(parsed?.answers[0]?.findingId).toBe("f2");
    expect(parsed?.answers[0]?.answer).toBe("Launch on 2027-02-01");

    // Also accepts plain clarification notes when openQuestions is already empty or starts with 'Quick...'
    const fallbackNote = parseClarificationReplyFlexible(
      "Quick update: client confirmed domain access is ready.",
      [],
      brief.projectTitle
    );
    expect(fallbackNote).not.toBeNull();
    expect(fallbackNote?.answers[0]?.answer).toContain("Quick update:");
  });

  it("treats clarify sync as connected ONLY when this browser already holds the saved project snapshot", () => {
    const storeMap = new Map<string, string>();
    const store = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v);
      },
      removeItem: (k: string) => {
        storeMap.delete(k);
      },
    };

    // On a client's separate device (no saved snapshot in localStorage), projectId alone is NOT synced
    expect(canSyncReplyInCurrentBrowser("proj_remote_1", store)).toBe(false);
    const unsyncedCopy = buildClarifyStatusMessages({
      syncedConnected: false,
      projectTitle: "Bakery Website",
      rating: 5,
    });
    expect(unsyncedCopy.popupTitle.toLowerCase()).toContain("not sent yet");
    expect(unsyncedCopy.thankYouBody.toLowerCase()).toContain("not");
    expect(unsyncedCopy.thankYouBody.toLowerCase()).not.toContain("delivered");
    expect(unsyncedCopy.feedbackNotice.toLowerCase()).toContain("not");

    // When the browser DOES hold the workspace snapshot for that projectId, auto-sync IS active
    storeMap.set("briefready_clarify_snap_proj_local_1", JSON.stringify({ v: 1, projectTitle: "Local", summary: "", confirmedPoints: [], questions: [] }));
    expect(canSyncReplyInCurrentBrowser("proj_local_1", store)).toBe(true);
    const syncedCopy = buildClarifyStatusMessages({
      syncedConnected: true,
      projectTitle: "Local",
      rating: 5,
    });
    expect(syncedCopy.popupTitle).toBe("Answers connected to BriefReady!");
  });

  it("shows invalid link error instead of sample snapshot when a token or projectId fails to load", () => {
    const emptyStore = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };

    // No projectId and no token -> sample preview allowed
    expect(
      resolveClarifySnapshotState({ projectId: "", token: "", storage: emptyStore }).kind
    ).toBe("sample");

    // Corrupted token -> MUST return invalid (never sample fallback)
    const badToken = resolveClarifySnapshotState({
      projectId: "",
      token: "corrupted-invalid-token",
      storage: emptyStore,
    });
    expect(badToken.kind).toBe("invalid");

    // Unknown projectId without valid token -> MUST return invalid
    const missingProject = resolveClarifySnapshotState({
      projectId: "proj_does_not_exist",
      token: "",
      storage: emptyStore,
    });
    expect(missingProject.kind).toBe("invalid");

    // Valid token with unknown projectId -> loads from token cleanly
    const validToken = encodeClarificationSnapshot(sampleEditableBrief());
    const fromToken = resolveClarifySnapshotState({
      projectId: "proj_other_device",
      token: validToken,
      storage: emptyStore,
    });
    expect(fromToken.kind).toBe("loaded");
  });

  it("Bug 1: sends only client words (not Q: prompt lines) into replyMessageText and re-analysis thread so landing-page questions never self-confirm", async () => {
    const { analyzeClientRequest } = await import("../server/services/analyzeService.js");
    const { MockLlmAdapter } = await import("../server/adapters/mockAdapter.js");
    const {
      briefStateFromAnalysis,
      composeProjectThreadText,
      createProjectHistoryEntry,
    } = await import("../client/src/utils/projectHistory.js");

    const adapter = new MockLlmAdapter();
    const initial = await analyzeClientRequest("We need a landing page", adapter);
    const entry = createProjectHistoryEntry({
      id: "proj_lp",
      submittedText: "We need a landing page",
      rawMessageText: "We need a landing page",
      validated: initial,
    });
    const prevBrief = briefStateFromAnalysis(initial);

    const { replyMessageText } = queueClarificationReplyToBrief({
      prevBrief,
      reply: {
        v: 1,
        projectTitle: prevBrief.projectTitle,
        respondedAt: "2026-12-17T11:00:00.000Z",
        answers: prevBrief.questions.map((q) => ({
          questionId: q.id,
          findingId: q.findingId,
          question: q.question,
          answer: "Not decided yet",
        })),
      },
    });

    // Client-only analysis text must NOT include our own "Q: ..." question strings
    expect(replyMessageText).not.toMatch(/(^|\n)Q:\s/);
    expect(replyMessageText.toLowerCase()).not.toContain("waitlist signup");
    expect(replyMessageText.toLowerCase()).not.toContain("analytics");

    const combined = composeProjectThreadText([
      ...entry.messages.map((m) => ({ label: m.label, text: m.text })),
      { label: "Client Clarification", text: replyMessageText },
      { label: "Follow-up #2", text: "Thanks" },
    ]);

    const reanalyzed = await analyzeClientRequest(combined, adapter);
    const confirmedQuotes = reanalyzed.findings
      .filter((f) => f.status === "CONFIRMED")
      .flatMap((f) => f.quotes.map((q) => q.toLowerCase()));
    expect(confirmedQuotes.some((q) => q.includes("signup"))).toBe(false);
    expect(confirmedQuotes.some((q) => q.includes("analytics"))).toBe(false);
  });

  it("Bug 2 & human review: queuing never auto-confirms or excludes, and Confirm / Exclude / Keep open produce exact states including edited wording", () => {
    const baseBrief: EditableBriefState = {
      ...sampleEditableBrief(),
      findings: [
        ...sampleEditableBrief().findings,
        {
          id: "f3",
          category: "Blog / CMS",
          status: "UNCLEAR",
          quotes: ["blog"],
          explanation: "Unclear if blog is needed.",
          question: "Should we include a blog in v1?",
          origin: "extracted",
        },
        {
          id: "f4",
          category: "Integration",
          status: "UNCLEAR",
          quotes: ["Stripe"],
          explanation: "Unclear if Stripe is needed.",
          question: "Is Stripe checkout needed for v1?",
          origin: "extracted",
        },
        {
          id: "f5",
          category: "Budget",
          status: "MISSING",
          quotes: [],
          explanation: "Budget pending.",
          question: "What is your target budget?",
          origin: "extracted",
        },
        {
          id: "f6",
          category: "Catalog & Order Rules",
          status: "UNCLEAR",
          quotes: ["online store"],
          explanation: "SKU count and checkout scope unclear.",
          question:
            "For the online store, roughly how many SKUs/products will launch initially, and do you need shipping rates, tax calculation, or inventory tracking?",
          origin: "extracted",
        },
      ],
      questions: [
        {
          id: "q1",
          rank: 1,
          question: "What target date replaces ASAP?",
          blockerLevel: "critical",
          rationale: "Schedule",
          findingId: "f2",
          origin: "extracted",
        },
        {
          id: "q2",
          rank: 2,
          question: "Should we include a blog in v1?",
          blockerLevel: "high",
          rationale: "Scope",
          findingId: "f3",
          origin: "extracted",
        },
        {
          id: "q3",
          rank: 3,
          question: "Is Stripe checkout needed for v1?",
          blockerLevel: "high",
          rationale: "Payments",
          findingId: "f4",
          origin: "extracted",
        },
        {
          id: "q4",
          rank: 4,
          question: "What is your target budget?",
          blockerLevel: "medium",
          rationale: "Budget",
          findingId: "f5",
          origin: "extracted",
        },
        {
          id: "q5",
          rank: 5,
          question:
            "For the online store, roughly how many SKUs/products will launch initially, and do you need shipping rates, tax calculation, or inventory tracking?",
          blockerLevel: "high",
          rationale: "Checkout rules",
          findingId: "f6",
          origin: "extracted",
        },
      ],
    };

    const { nextBrief: queued } = queueClarificationReplyToBrief({
      prevBrief: baseBrief,
      reply: {
        v: 1,
        replyId: "rep_four_examples",
        projectTitle: baseBrief.projectTitle,
        respondedAt: "2026-12-17T11:00:00.000Z",
        answers: [
          {
            questionId: "q3",
            findingId: "f4",
            question: "Is Stripe checkout needed for v1?",
            answer: "We don't want online payments",
          },
          {
            questionId: "q4",
            findingId: "f5",
            question: "What is your target budget?",
            answer: "I need to ask my partner first",
          },
          {
            questionId: "q2",
            findingId: "f3",
            question: "Should we include a blog in v1?",
            answer: "Yes",
          },
          {
            questionId: "q5",
            findingId: "f6",
            question:
              "For the online store, roughly how many SKUs/products will launch initially, and do you need shipping rates, tax calculation, or inventory tracking?",
            answer: "No, only digital downloads",
          },
        ],
      },
    });

    // 1. Nothing changed before human review
    expect(queued.findings).toEqual(baseBrief.findings);
    expect(queued.checklist).toHaveLength(1);
    expect(queued.exclusions).toHaveLength(0);
    expect(queued.questions).toHaveLength(5);
    expect(queued.pendingAnswerReviews).toHaveLength(4);

    // 2. Human clicks "Exclude" on "We don't want online payments"
    const p1 = queued.pendingAnswerReviews![0]!;
    const afterExclude = applyClarificationDecisionToBrief({
      prevBrief: queued,
      reviewItemId: p1.id,
      decision: "exclude",
      nowIso: "2026-12-17T11:01:00.000Z",
    });
    expect(afterExclude.nextBrief.findings.find((f) => f.id === "f4")?.status).not.toBe("CONFIRMED");
    expect(afterExclude.nextBrief.checklist).toHaveLength(1);
    expect(
      afterExclude.nextBrief.exclusions.some((ex) =>
        ex.rationale.includes("We don't want online payments")
      )
    ).toBe(true);
    expect(afterExclude.nextBrief.questions.some((q) => q.id === "q3")).toBe(false);

    // 3. Human clicks "Keep open" on "I need to ask my partner first"
    const p2 = queued.pendingAnswerReviews![1]!;
    const afterKeepOpen = applyClarificationDecisionToBrief({
      prevBrief: afterExclude.nextBrief,
      reviewItemId: p2.id,
      decision: "keep_open",
      nowIso: "2026-12-17T11:02:00.000Z",
    });
    const budgetFinding = afterKeepOpen.nextBrief.findings.find((f) => f.id === "f5");
    expect(budgetFinding?.status).toBe("UNCLEAR");
    expect(budgetFinding?.quotes).toContain("I need to ask my partner first");
    expect(budgetFinding?.explanation).toContain("I need to ask my partner first");
    expect(afterKeepOpen.nextBrief.questions.some((q) => q.id === "q4")).toBe(true);

    // 4. Human edits wording and clicks "Confirm" on "No, only digital downloads"
    const p4 = queued.pendingAnswerReviews![3]!;
    const afterConfirmEdited = applyClarificationDecisionToBrief({
      prevBrief: afterKeepOpen.nextBrief,
      reviewItemId: p4.id,
      decision: "confirm",
      confirmedWording: "Digital downloads only (no physical shipping or tax)",
      nowIso: "2026-12-17T11:03:00.000Z",
    });
    const catalogFinding = afterConfirmEdited.nextBrief.findings.find((f) => f.id === "f6");
    expect(catalogFinding?.status).toBe("CONFIRMED");
    expect(catalogFinding?.quotes).toContain("No, only digital downloads");
    expect(
      afterConfirmEdited.nextBrief.checklist.some(
        (c) =>
          c.title ===
          "Confirm & implement Catalog & Order Rules: Digital downloads only (no physical shipping or tax)"
      )
    ).toBe(true);
    expect(afterConfirmEdited.diff.decision).toBe("confirm");
  });

  it("classifies misclassified sentences accurately and returns 'unsure' when ambiguous", () => {
    expect(classifyClarificationAnswer("We don't want online payments")).toBe("refusal");
    expect(classifyClarificationAnswer("I need to ask my partner first")).toBe("unsure");
    expect(classifyClarificationAnswer("Yes")).toBe("unsure");
    expect(classifyClarificationAnswer("No, only digital downloads")).toBe("unsure");
    expect(classifyClarificationAnswer("We won't be doing that")).toBe("refusal");
    expect(classifyClarificationAnswer("Not really needed")).toBe("refusal");
    expect(classifyClarificationAnswer("We have not thought about it")).toBe("unsure");
    expect(classifyClarificationAnswer("No preference, you decide")).toBe("unsure");
    expect(classifyClarificationAnswer("No more than 50 products")).toBe("confirmed");
  });

  it("creates Client Clarification finding when confirming an answer with no related finding and excludes pending items from exports", async () => {
    const base = sampleEditableBrief();
    const { nextBrief: queued } = queueClarificationReplyToBrief({
      prevBrief: base,
      reply: {
        v: 1,
        replyId: "rep_unmapped",
        projectTitle: base.projectTitle,
        respondedAt: "2026-12-18T02:00:00.000Z",
        answers: [
          {
            questionId: "q_custom",
            question: "Should admin notifications go to Slack?",
            answer: "Yes, send new booking alerts to #dispatch on Slack.",
          },
        ],
      },
    });

    // Exports must NOT contain unreviewed pending answer text and MUST note awaiting review
    const { formatBriefAsMarkdown } = await import("../client/src/utils/formatCopy.js");
    const meta = { provider: getProviderPublicInfo("mock") };
    const pendingMd = formatBriefAsMarkdown(queued, meta);
    expect(pendingMd).not.toContain("#dispatch");
    expect(pendingMd).toContain("1 client answer awaiting review");

    const pendingNotes = buildShareableClientNotes(queued);
    expect(pendingNotes).not.toContain("#dispatch");
    expect(pendingNotes).toContain("1 client answer awaiting review");

    const pendingDocx = await createConfirmedBriefDocxBlob(queued, meta);
    expect(pendingDocx.size).toBeGreaterThan(1000);
    const pendingPdf = await createConfirmedBriefPdfBlob(queued, meta);
    const pdfText = await pendingPdf.text();
    expect(pdfText).not.toContain("#dispatch");

    // Confirming the unmapped pending answer creates the "Client Clarification" CONFIRMED finding
    const reviewId = queued.pendingAnswerReviews![0]!.id;
    const { nextBrief: confirmed } = applyClarificationDecisionToBrief({
      prevBrief: queued,
      reviewItemId: reviewId,
      decision: "confirm",
    });
    const addedFinding = confirmed.findings.find(
      (f) => f.category === "Client Clarification" && f.status === "CONFIRMED"
    );
    expect(addedFinding?.quotes).toContain(
      "Yes, send new booking alerts to #dispatch on Slack."
    );
    expect(
      confirmed.checklist.some((c) =>
        c.title.startsWith("Clarified requirement: Yes, send new booking alerts")
      )
    ).toBe(true);
  });

  it("truncates long clarified checklist items at word boundaries and clears resolved UNCLEAR manual verification", () => {
    const baseBrief: EditableBriefState = {
      ...sampleEditableBrief(),
      manualVerifications: [
        {
          id: "mv1",
          kind: "verify",
          title: "Manually verify all 1 UNCLEAR quote(s) against the raw client wording",
          rationale: "Confirm ambiguous terms directly.",
          relatedFindingId: "f2",
          completed: false,
          origin: "extracted",
        },
        {
          id: "mv2",
          kind: "action",
          title: "Confirm final asset handoff.",
          rationale: "Need copy ownership.",
          completed: false,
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
    };

    const longAnswer =
      "Use clean minimal branding, typography, layout rules, and register the domain with us on Cloudflare DNS once approved by legal";
    const { nextBrief: queued } = queueClarificationReplyToBrief({
      prevBrief: baseBrief,
      reply: {
        v: 1,
        replyId: "rep_trunc",
        projectTitle: baseBrief.projectTitle,
        respondedAt: "2026-12-18T04:00:00.000Z",
        answers: [
          {
            questionId: "q1",
            findingId: "f2",
            question: "What target date replaces ASAP?",
            answer: longAnswer,
          },
        ],
      },
    });
    const { nextBrief } = applyClarificationDecisionToBrief({
      prevBrief: queued,
      reviewItemId: queued.pendingAnswerReviews![0]!.id,
      decision: "confirm",
    });

    const addedItem = nextBrief.checklist.find((item) => item.id !== "c1");
    expect(addedItem).toBeDefined();
    expect(addedItem!.title.endsWith("...")).toBe(true);
    // Must not chop "Cloudflare" mid-word
    expect(addedItem!.title).not.toMatch(/Cloud[a-z]*\.\.\.$/);
    expect(addedItem!.title).toMatch(/\bon\.\.\.$/);
    expect(addedItem!.title.length).toBeLessThanOrEqual(135);

    // Since the sole UNCLEAR finding (f2) became CONFIRMED, the UNCLEAR verification item must be resolved
    expect(nextBrief.manualVerifications[0]?.title).toBe(
      "All previously UNCLEAR quotes have been clarified"
    );
    expect(nextBrief.manualVerifications[0]?.completed).toBe(true);
  });
});
