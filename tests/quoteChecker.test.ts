import { describe, expect, it } from "vitest";
import type { RawLlmExtraction } from "../shared/schema.js";
import { detectDeterministicContradictions } from "../server/services/contradictionDetector.js";
import {
  areAllOccurrencesNegated,
  extractNegatedExclusions,
  isMatchNegatedInClause,
} from "../server/validation/negation.js";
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

  it("replaces checklist titles whose main words are mostly absent from the client text while allowing normal action words", () => {
    const bakeryInput = "I need an app for my bakery.";
    const extraction: RawLlmExtraction = {
      projectTitle: "Bakery App",
      summary: "Summary",
      findings: [
        {
          id: "f1",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["app"],
          explanation: "Client wants an app.",
          origin: "extracted",
        },
        {
          id: "f2",
          category: "Business",
          status: "CONFIRMED",
          quotes: ["bakery"],
          explanation: "Bakery business mentioned.",
          origin: "extracted",
        },
      ],
      checklist: [
        {
          id: "c_invented",
          title: "Build driver tracking with live map and SMS alerts",
          findingIds: ["f1", "f2"],
          origin: "extracted",
          completed: false,
        },
        {
          id: "c_valid",
          title: "Build app for bakery",
          findingIds: ["f1", "f2"],
          origin: "extracted",
          completed: false,
        },
      ],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [],
    };

    const result = verifyAndReconcileExtraction(extraction, bakeryInput);

    const invented = result.checklist.find((c) => c.id === "c_invented");
    expect(invented).toBeTruthy();
    expect(invented?.title).not.toContain("driver tracking");
    expect(invented?.title.toLowerCase()).toContain("app");
    expect(result.warnings.some((w) => w.includes("c_invented"))).toBe(true);

    // Valid title with normal action word ("Build") and client words ("app", "bakery") must stay untouched
    const valid = result.checklist.find((c) => c.id === "c_valid");
    expect(valid?.title).toBe("Build app for bakery");
  });

  it("handles curly apostrophes, comma/or lists, post-item negation, and affirmative pivots in negation.ts", () => {
    const curlyList = "We don’t need login, Stripe, or a mobile app";
    for (const term of ["login", "Stripe", "mobile app"]) {
      expect(isMatchNegatedInClause(curlyList, curlyList.indexOf(term))).toBe(true);
      expect(areAllOccurrencesNegated(curlyList, term)).toBe(true);
    }

    const noList = "No blog, gallery or contact form";
    for (const term of ["blog", "gallery", "contact form"]) {
      expect(areAllOccurrencesNegated(noList, term)).toBe(true);
    }

    const postNeg = "Stripe is not needed and login isn’t required.";
    expect(areAllOccurrencesNegated(postNeg, "Stripe")).toBe(true);
    expect(areAllOccurrencesNegated(postNeg, "login")).toBe(true);

    const notYetAndNeed = "We have no website yet and need a website with login";
    expect(areAllOccurrencesNegated(notYetAndNeed, "website")).toBe(false);
    expect(areAllOccurrencesNegated(notYetAndNeed, "login")).toBe(false);

    const butAdd = "No blog, but add a gallery";
    expect(areAllOccurrencesNegated(butAdd, "blog")).toBe(true);
    expect(areAllOccurrencesNegated(butAdd, "gallery")).toBe(false);

    const onlyPivot = "We don’t need a mobile app, only a website";
    expect(areAllOccurrencesNegated(onlyPivot, "mobile app")).toBe(true);
    expect(areAllOccurrencesNegated(onlyPivot, "website")).toBe(false);

    expect(extractNegatedExclusions(curlyList)).toEqual(
      expect.arrayContaining(["login", "Stripe", "mobile app"])
    );
  });

  it("ignores non-negations ('no later than', 'no rush', 'no problem'), ends comma negation on new verb, supports skip/exclude/leave out, and attaches questions to downgraded negated items", () => {
    const noLater = "Launch our online store, no later than June, with PayPal checkout.";
    expect(areAllOccurrencesNegated(noLater, "online store")).toBe(false);
    expect(areAllOccurrencesNegated(noLater, "PayPal")).toBe(false);
    expect(areAllOccurrencesNegated(noLater, "checkout")).toBe(false);

    const noRush = "Build a website, no rush on timeline, with Stripe.";
    expect(areAllOccurrencesNegated(noRush, "website")).toBe(false);
    expect(areAllOccurrencesNegated(noRush, "Stripe")).toBe(false);

    const noProblem = "No problem on hosting, add a gallery and login.";
    expect(areAllOccurrencesNegated(noProblem, "gallery")).toBe(false);
    expect(areAllOccurrencesNegated(noProblem, "login")).toBe(false);

    const noLoginStripeReq = "No login, Stripe checkout is required.";
    expect(areAllOccurrencesNegated(noLoginStripeReq, "login")).toBe(true);
    expect(areAllOccurrencesNegated(noLoginStripeReq, "Stripe")).toBe(false);
    expect(areAllOccurrencesNegated(noLoginStripeReq, "checkout")).toBe(false);

    const bookingPivot = "Our site has no booking system, please add a booking system.";
    expect(areAllOccurrencesNegated(bookingPivot, "booking system")).toBe(false);

    expect(areAllOccurrencesNegated("Skip the blog.", "blog")).toBe(true);
    expect(areAllOccurrencesNegated("Exclude Stripe and PayPal.", "Stripe")).toBe(true);
    expect(areAllOccurrencesNegated("Leave out the gallery.", "gallery")).toBe(true);

    // When an LLM wrongly marks an ambiguously negated phrase as CONFIRMED,
    // quoteChecker must downgrade it to UNCLEAR with a question (not silently drop it).
    const ambiguousInput = "Build a website, probably don't need login.";
    const downgradedResult = verifyAndReconcileExtraction(
      {
        projectTitle: "Website",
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
            category: "Security & Auth",
            status: "CONFIRMED",
            quotes: ["login"],
            explanation: "Login mentioned.",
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
            title: "Implement login",
            findingIds: ["f2"],
            origin: "extracted",
            completed: false,
          },
        ],
        questions: [],
        upcomingQuestions: [],
        manualVerifications: [],
        contradictions: [],
      },
      ambiguousInput
    );

    const loginFinding = downgradedResult.findings.find((f) => f.id === "f2");
    expect(loginFinding?.status).toBe("UNCLEAR");
    expect(loginFinding?.question).toBeTruthy();
    expect(
      downgradedResult.questions.some(
        (q) => q.findingId === "f2" && q.question.toLowerCase().includes("login")
      )
    ).toBe(true);
    expect(downgradedResult.checklist.some((c) => c.id === "c2")).toBe(false);
  });

  it("Bug 7: contradictionDetector ignores negated terms like 'no CRM', 'no login', and 'no mobile apps' while keeping 'no backend' and 'no payments'", () => {
    const noCrm = detectDeterministicContradictions("Affordable website with no CRM.");
    expect(noCrm.some((c) => c.quotes.includes("CRM"))).toBe(false);

    const noLogin = detectDeterministicContradictions("Static website with no login.");
    expect(noLogin.some((c) => c.quotes.includes("login"))).toBe(false);

    const noMobile = detectDeterministicContradictions("Simple landing page ASAP, no mobile apps.");
    expect(noMobile.some((c) => c.quotes.some((q) => /mobile/i.test(q)))).toBe(false);

    const noBackendConflict = detectDeterministicContradictions(
      "Website with no backend and an admin dashboard."
    );
    expect(noBackendConflict.some((c) => c.quotes.includes("no backend"))).toBe(true);

    const noPaymentsConflict = detectDeterministicContradictions(
      "Website with no payments, add Stripe checkout."
    );
    expect(noPaymentsConflict.some((c) => c.quotes.includes("no payments"))).toBe(true);
  });
});
