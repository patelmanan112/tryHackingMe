import { describe, expect, it } from "vitest";
import type { RawLlmExtraction } from "../shared/schema.js";
import { verifyAndReconcileExtraction } from "../server/validation/quoteChecker.js";

describe("Quote Checker & Reconciliation", () => {
  const sourceInput = "Build a website with a gallery ASAP.";

  it("keeps CONFIRMED findings when quotes match the input verbatim", () => {
    const extraction: RawLlmExtraction = {
      projectTitle: "Website with Gallery",
      summary: "Summary",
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
          id: "f2",
          category: "Feature",
          status: "CONFIRMED",
          quotes: ["gallery"],
          explanation: "Gallery requested.",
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
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
    };

    const result = verifyAndReconcileExtraction(extraction, sourceInput);
    expect(result.findings[0]?.status).toBe("CONFIRMED");
    expect(result.findings[0]?.flaggedForReview).toBeUndefined();
    expect(result.checklist).toHaveLength(1);
    expect(result.warnings).toHaveLength(0);
  });

  it("downgrades CONFIRMED to UNCLEAR, flags for review, and strips checklist references when a quote fails", () => {
    const extraction: RawLlmExtraction = {
      projectTitle: "Website with Gallery",
      summary: "Summary",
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
          id: "f2",
          category: "Platform",
          status: "CONFIRMED",
          quotes: ["WordPress"], // Hallucinated quote not in sourceInput
          explanation: "Client wants WordPress.",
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
          title: "Set up WordPress",
          findingIds: ["f2"],
          origin: "extracted",
          completed: false,
        },
      ],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
    };

    const result = verifyAndReconcileExtraction(extraction, sourceInput);

    const downgraded = result.findings.find((f) => f.id === "f2");
    expect(downgraded?.status).toBe("UNCLEAR");
    expect(downgraded?.flaggedForReview).toBe(true);
    expect(downgraded?.quotes).toEqual([]);

    // Checklist must reference CONFIRMED finding IDs only (c2 must be removed)
    expect(result.checklist).toHaveLength(1);
    expect(result.checklist[0]?.id).toBe("c1");
    expect(result.checklist[0]?.findingIds).toEqual(["f1"]);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it("enforces exact case-sensitive substring matching", () => {
    const extraction: RawLlmExtraction = {
      projectTitle: "Website",
      summary: "Summary",
      findings: [
        {
          id: "f1",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["Website"], // Capital W does not appear verbatim in "Build a website with a gallery ASAP."
          explanation: "Website requested.",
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
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
    };

    const result = verifyAndReconcileExtraction(extraction, sourceInput);
    expect(result.findings[0]?.status).toBe("UNCLEAR");
    expect(result.findings[0]?.flaggedForReview).toBe(true);
    expect(result.checklist).toHaveLength(0);
  });

  it("removes unverified quotes from UNCLEAR findings and flags them", () => {
    const extraction: RawLlmExtraction = {
      projectTitle: "Website",
      summary: "Summary",
      findings: [
        {
          id: "f3",
          category: "Timeline",
          status: "UNCLEAR",
          quotes: ["ASAP", "next Tuesday"], // "next Tuesday" is fabricated
          explanation: "Urgent timeline.",
          origin: "extracted",
        },
      ],
      checklist: [],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
    };

    const result = verifyAndReconcileExtraction(extraction, sourceInput);
    expect(result.findings[0]?.status).toBe("UNCLEAR");
    expect(result.findings[0]?.quotes).toEqual(["ASAP"]);
    expect(result.findings[0]?.flaggedForReview).toBe(true);
  });
});
