import { describe, expect, it } from "vitest";
import {
  FindingSchema,
  RawLlmExtractionSchema,
  type RawLlmExtraction,
} from "../shared/schema.js";

function makeValidExtraction(): RawLlmExtraction {
  return {
    projectTitle: "Website with Gallery",
    summary: "Client requested a website with a gallery ASAP.",
    findings: [
      {
        id: "f1",
        category: "Deliverable",
        status: "CONFIRMED",
        quotes: ["website"],
        explanation: "Website is explicitly requested.",
        origin: "extracted",
      },
      {
        id: "f2",
        category: "Feature",
        status: "CONFIRMED",
        quotes: ["gallery"],
        explanation: "Gallery feature is explicitly requested.",
        origin: "extracted",
      },
      {
        id: "f3",
        category: "Timeline",
        status: "UNCLEAR",
        quotes: ["ASAP"],
        explanation: "ASAP has no concrete date.",
        question: "What is the exact delivery date?",
        origin: "extracted",
      },
      {
        id: "f4",
        category: "Pages / Structure",
        status: "MISSING",
        quotes: [],
        explanation: "Page list is not specified.",
        question: "Which pages are needed?",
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
      {
        id: "c2",
        title: "Implement gallery",
        findingIds: ["f2"],
        origin: "extracted",
        completed: false,
      },
    ],
    questions: [
      {
        id: "q1",
        rank: 1,
        question: "What is the exact delivery date?",
        blockerLevel: "critical",
        rationale: "Timeline blocks planning.",
        findingId: "f3",
        origin: "extracted",
      },
      {
        id: "q2",
        rank: 2,
        question: "Which pages are needed?",
        blockerLevel: "high",
        rationale: "Scope blocks estimation.",
        findingId: "f4",
        origin: "extracted",
      },
    ],
    upcomingQuestions: [],
    manualVerifications: [],
    contradictions: [],
  };
}

describe("Shared Zod Schema Rules", () => {
  it("accepts a valid extraction matching all invariants", () => {
    const valid = makeValidExtraction();
    const result = RawLlmExtractionSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("rejects CONFIRMED findings with no quotes", () => {
    const result = FindingSchema.safeParse({
      id: "f1",
      category: "Deliverable",
      status: "CONFIRMED",
      quotes: [],
      explanation: "Missing quote",
      origin: "extracted",
    });
    expect(result.success).toBe(false);
  });

  it("rejects MISSING findings that include quotes", () => {
    const result = FindingSchema.safeParse({
      id: "f4",
      category: "Budget",
      status: "MISSING",
      quotes: ["some quote"],
      explanation: "Should not have quotes",
      origin: "extracted",
    });
    expect(result.success).toBe(false);
  });

  it("rejects checklist items referencing UNCLEAR or MISSING findings", () => {
    const badChecklist = makeValidExtraction();
    badChecklist.checklist.push({
      id: "c3",
      title: "Deliver ASAP",
      findingIds: ["f3"],
      origin: "extracted",
      completed: false,
    });

    const result = RawLlmExtractionSchema.safeParse(badChecklist);
    expect(result.success).toBe(false);
  });

  it("rejects checklist items referencing unknown finding IDs", () => {
    const badChecklist = makeValidExtraction();
    badChecklist.checklist[0]!.findingIds = ["f999"];

    const result = RawLlmExtractionSchema.safeParse(badChecklist);
    expect(result.success).toBe(false);
  });

  it("rejects checklist items with empty findingIds", () => {
    const badChecklist = makeValidExtraction();
    badChecklist.checklist[0]!.findingIds = [];

    const result = RawLlmExtractionSchema.safeParse(badChecklist);
    expect(result.success).toBe(false);
  });

  it("rejects questions that are out of blocker severity order", () => {
    const badQuestions = makeValidExtraction();
    badQuestions.questions = [
      {
        id: "q1",
        rank: 1,
        question: "Minor question",
        blockerLevel: "low",
        rationale: "Low priority",
        origin: "extracted",
      },
      {
        id: "q2",
        rank: 2,
        question: "Critical blocker",
        blockerLevel: "critical",
        rationale: "Blocks everything",
        origin: "extracted",
      },
    ];

    const result = RawLlmExtractionSchema.safeParse(badQuestions);
    expect(result.success).toBe(false);
  });
});
