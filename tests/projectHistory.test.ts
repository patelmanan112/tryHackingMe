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
});
