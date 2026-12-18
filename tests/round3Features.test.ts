import { describe, expect, it } from "vitest";
import { getProviderPublicInfo } from "../shared/providerInfo.js";
import {
  applyClarificationReplyToBrief,
  buildClarifyStatusMessages,
  canSyncReplyInCurrentBrowser,
  decodeClarificationSnapshot,
  encodeClarificationReplyBlock,
  encodeClarificationSnapshot,
  parseClarificationReplyFlexible,
  parseClarificationReplyInput,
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

  it("imports structured client reply tokens and computes v1 -> v2 scope diff", () => {
    const brief = sampleEditableBrief();
    const block = encodeClarificationReplyBlock({
      v: 1,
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

    const { nextBrief, diff, replyMessageText } = applyClarificationReplyToBrief({
      prevBrief: brief,
      reply: parsed!,
    });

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
    expect(replyMessageText).toContain("Launch target is 2027-01-20.");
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
  });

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

    const { replyMessageText } = applyClarificationReplyToBrief({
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

  it("Bug 2: keeps uncertain/non-committal answers UNCLEAR with questions open and puts clear refusals in exclusions", () => {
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
          category: "Content Ownership",
          status: "MISSING",
          quotes: [],
          explanation: "Content owner pending.",
          question: "Who supplies photos and copy?",
          origin: "extracted",
        },
        {
          id: "f7",
          category: "Feature",
          status: "UNCLEAR",
          quotes: ["later"],
          explanation: "Deferred feature.",
          question: "Should gallery filters ship in v1?",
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
          question: "Who supplies photos and copy?",
          blockerLevel: "medium",
          rationale: "Assets",
          findingId: "f6",
          origin: "extracted",
        },
        {
          id: "q6",
          rank: 6,
          question: "Should gallery filters ship in v1?",
          blockerLevel: "low",
          rationale: "Phasing",
          findingId: "f7",
          origin: "extracted",
        },
      ],
    };

    const { nextBrief, diff } = applyClarificationReplyToBrief({
      prevBrief: baseBrief,
      reply: {
        v: 1,
        projectTitle: baseBrief.projectTitle,
        respondedAt: "2026-12-17T11:00:00.000Z",
        answers: [
          { questionId: "q1", findingId: "f2", question: "Date?", answer: "not decided" },
          { questionId: "q2", findingId: "f3", question: "Blog?", answer: "No" },
          { questionId: "q3", findingId: "f4", question: "Stripe?", answer: "not needed" },
          { questionId: "q4", findingId: "f5", question: "Budget?", answer: "not sure" },
          { questionId: "q5", findingId: "f6", question: "Copy?", answer: "ok" },
          { questionId: "q6", findingId: "f7", question: "Filters?", answer: "later" },
        ],
      },
    });

    // None of "No", "not needed", "not sure", "not decided", "later", or ambiguous "ok" may become CONFIRMED
    const newlyConfirmed = nextBrief.findings.filter(
      (f) => f.id !== "f1" && f.status === "CONFIRMED"
    );
    expect(newlyConfirmed).toHaveLength(0);
    // Only pre-existing c1 checklist item may remain
    expect(nextBrief.checklist).toHaveLength(1);
    expect(diff.addedChecklistTitles).toHaveLength(0);

    // Clear refusals ("No", "not needed") go into exclusions
    expect(nextBrief.exclusions.length).toBeGreaterThanOrEqual(2);

    // Uncertain/ambiguous answers ("not decided", "not sure", "ok", "later") keep finding UNCLEAR & question open
    for (const id of ["f2", "f5", "f6", "f7"]) {
      expect(nextBrief.findings.find((f) => f.id === id)?.status).toBe("UNCLEAR");
    }
    expect(nextBrief.questions.map((q) => q.id)).toEqual(
      expect.arrayContaining(["q1", "q4", "q5", "q6"])
    );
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
    const { nextBrief } = applyClarificationReplyToBrief({
      prevBrief: baseBrief,
      reply: {
        v: 1,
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
