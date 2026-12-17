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
});
