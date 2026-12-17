import { describe, expect, it } from "vitest";
import { getProviderPublicInfo } from "../shared/providerInfo.js";
import {
  formatBriefAsMarkdown,
  formatQuestionsForCopy,
  type EditableBriefState,
} from "../client/src/utils/formatCopy.js";
import { buildHighlightedSegments } from "../client/src/utils/highlightQuotes.js";

describe("Quote Highlighting & Copy Formatters", () => {
  it("highlights exact occurrences of quotes in original text", () => {
    const segments = buildHighlightedSegments(
      "Build a website with a gallery ASAP.",
      ["website", "ASAP"]
    );

    expect(segments.filter((s) => s.highlighted).map((s) => s.text)).toEqual([
      "website",
      "ASAP",
    ]);
    expect(segments.map((s) => s.text).join("")).toBe(
      "Build a website with a gallery ASAP."
    );
  });

  it("merges overlapping quote spans cleanly", () => {
    const segments = buildHighlightedSegments("Build an e-commerce website ASAP.", [
      "e-commerce website",
      "website",
    ]);
    expect(segments.filter((s) => s.highlighted).map((s) => s.text)).toEqual([
      "e-commerce website",
    ]);
  });

  it("marks draft status and user-edited items in copied markdown brief", () => {
    const state: EditableBriefState = {
      projectTitle: "Website with Gallery",
      titleEditedByUser: true,
      summary: "Needs delivery date and page list.",
      summaryEditedByUser: false,
      sourceType: "audio",
      findings: [
        {
          id: "f1",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["website"],
          explanation: "Website requested.",
          origin: "extracted",
        },
        {
          id: "u1",
          category: "Accessibility",
          status: "UNCLEAR",
          quotes: [],
          explanation: "WCAG AA target assumed by team.",
          origin: "user",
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
        {
          id: "uc1",
          title: "Verify WCAG AA scope",
          findingIds: [],
          origin: "user",
          completed: false,
        },
      ],
      questions: [
        {
          id: "q1",
          rank: 1,
          question: "What is the exact delivery date?",
          blockerLevel: "critical",
          rationale: "Blocks schedule.",
          origin: "extracted",
        },
      ],
      upcomingQuestions: [
        {
          id: "uq1",
          phase: "Pre-Launch",
          question: "Who owns DNS access for cutover?",
          triggerCondition: "Before production deploy",
          origin: "extracted",
        },
      ],
      manualVerifications: [
        {
          id: "mv1",
          kind: "verify",
          title: "Verify current domain registrar",
          rationale: "Avoid launch blockers",
          completed: false,
          origin: "user",
        },
      ],
      contradictions: [],
      milestones: [
        {
          id: "ms1",
          phase: "Phase 1 · Discovery",
          deliverables: "Confirm sitemap & gallery layout",
          estimate: "2 days",
          origin: "user",
        },
      ],
      exclusions: [
        {
          id: "ex1",
          label: "Stock photo licensing",
          rationale: "Client supplies images directly",
          origin: "user",
        },
      ],
    };

    const md = formatBriefAsMarkdown(state, {
      provider: getProviderPublicInfo("mock"),
    });
    expect(md).toContain("DRAFT — REQUIRES MANUAL REVIEW");
    expect(md).toContain("Transcribed Call / Audio");
    expect(md).toContain("*(User-edited)*");
    expect(md).toContain("NOT client-confirmed");
    expect(md).toContain("User-Added / Edited Checklist Items (Not Client-Confirmed)");
    expect(md).toContain("Upcoming / Next-Stage Questions");
    expect(md).toContain("Manual Verifications & Internal Actions");
    expect(md).toContain("Proposed Milestones & Effort Plan");
    expect(md).toContain("Explicit Out-of-Scope Exclusions");

    const questionsText = formatQuestionsForCopy(
      state.questions,
      state.upcomingQuestions
    );
    expect(questionsText).toContain("1. [CRITICAL] What is the exact delivery date?");
    expect(questionsText).toContain("1. [Pre-Launch] Who owns DNS access for cutover?");
  });
});
