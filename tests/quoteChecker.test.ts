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
      contradictions: [],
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
      contradictions: [],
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
      contradictions: [],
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
      contradictions: [],
    };

    const result = verifyAndReconcileExtraction(extraction, sourceInput);
    expect(result.findings[0]?.status).toBe("UNCLEAR");
    expect(result.findings[0]?.quotes).toEqual(["ASAP"]);
    expect(result.findings[0]?.flaggedForReview).toBe(true);
  });

  it("verifies contradiction quotes and detects deterministic cross-message conflicts", () => {
    const multiMessageInput =
      "[Initial Request]\nSimple website in two months on a tight budget.\n\n[Follow-up #1]\nActually we need a multi-vendor marketplace with Stripe Connect ready next week.";
    const extraction: RawLlmExtraction = {
      projectTitle: "Marketplace Conflict",
      summary: "Conflicting timeline and budget constraints.",
      findings: [
        {
          id: "f1",
          category: "Feature",
          status: "CONFIRMED",
          quotes: ["marketplace"],
          explanation: "Marketplace requested.",
          origin: "extracted",
        },
      ],
      checklist: [
        {
          id: "c1",
          title: "Marketplace scope",
          findingIds: ["f1"],
          origin: "extracted",
          completed: false,
        },
      ],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [
        {
          id: "c_bad",
          title: "Hallucinated conflict",
          severity: "high",
          category: "Fake",
          explanation: "Not in input.",
          quotes: ["nonexistent quote"],
          recommendation: "Drop it.",
          origin: "extracted",
        },
      ],
    };

    const result = verifyAndReconcileExtraction(extraction, multiMessageInput);
    expect(result.warnings.some((w) => w.includes("Hallucinated conflict"))).toBe(true);
    expect(result.contradictions.some((c) => c.title === "Hallucinated conflict")).toBe(false);
    expect(result.contradictions.length).toBeGreaterThanOrEqual(2);
    for (const flag of result.contradictions) {
      expect(flag.quotes.length).toBeGreaterThan(0);
      for (const q of flag.quotes) {
        expect(multiMessageInput.includes(q)).toBe(true);
      }
    }
  });

  it("requires whole-word/phrase boundaries so 'app' fails inside 'happy' and strips invented platforms/services from checklist titles", () => {
    const bakeryInput = "I am happy with my bakery.";
    const extraction: RawLlmExtraction = {
      projectTitle: "Bakery Brief",
      summary: "Summary",
      findings: [
        {
          id: "f1",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["app"], // Substring inside "happy" — must NOT match!
          explanation: "Client wants an app.",
          origin: "extracted",
        },
        {
          id: "f2",
          category: "Business",
          status: "CONFIRMED",
          quotes: ["bakery"],
          explanation: "Bakery business confirmed.",
          origin: "extracted",
        },
      ],
      checklist: [
        {
          id: "c1",
          title: "Build iOS app with Stripe payments",
          findingIds: ["f1"],
          origin: "extracted",
          completed: false,
        },
        {
          id: "c2",
          title: "Build iOS app with Stripe payments for bakery",
          findingIds: ["f2"],
          origin: "extracted",
          completed: false,
        },
      ],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [
        {
          id: "contra_bad",
          title: "Substring contradiction",
          severity: "high",
          category: "Scope",
          explanation: "Uses substring 'app'.",
          quotes: ["app"],
          recommendation: "Drop it.",
          origin: "extracted",
        },
      ],
    };

    const result = verifyAndReconcileExtraction(extraction, bakeryInput);

    // f1 ("app" inside "happy") must be downgraded and c1 removed
    const f1 = result.findings.find((f) => f.id === "f1");
    expect(f1?.status).toBe("UNCLEAR");
    expect(f1?.quotes).toEqual([]);
    expect(result.checklist.some((c) => c.id === "c1")).toBe(false);

    // c2 referenced confirmed f2 ("bakery") but invented iOS & Stripe — title must be sanitized
    const c2 = result.checklist.find((c) => c.id === "c2");
    expect(c2).toBeTruthy();
    expect(c2?.title.toLowerCase()).toContain("bakery");
    expect(c2?.title).not.toMatch(/\biOS\b|\bStripe\b/i);
    expect(result.warnings.some((w) => w.includes("c2") || w.includes("Build iOS app"))).toBe(true);

    // Contradiction relying on substring "app" must be dropped
    expect(result.contradictions.some((c) => c.title === "Substring contradiction")).toBe(false);
  });
});
