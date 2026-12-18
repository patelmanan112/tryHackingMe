import { describe, expect, it } from "vitest";
import { getProviderPublicInfo } from "../shared/providerInfo.js";
import { analyzeClientRequest } from "../server/services/analyzeService.js";
import { MockLlmAdapter } from "../server/adapters/mockAdapter.js";
import type { EditableBriefState } from "../client/src/utils/formatCopy.js";
import { createConfirmedBriefDocxBlob, createConfirmedBriefPdfBlob } from "../client/src/utils/exportBriefDocs.js";
import { formatBriefAsMarkdown } from "../client/src/utils/formatCopy.js";
import {
  applyChangeRequestDecision,
  classifyChangeRequestAnalysis,
  formatChangeRequestCounter,
  lockProjectBriefScope,
  unlockProjectBriefScope,
} from "../client/src/utils/changeRequestCheck.js";

function makeBaseBriefForLock(): EditableBriefState {
  return {
    projectTitle: "Studio Portfolio Website",
    titleEditedByUser: false,
    summary: "Website with gallery and contact form; payments excluded.",
    summaryEditedByUser: false,
    sourceType: "text",
    findings: [
      {
        id: "f1",
        category: "Core Deliverable",
        status: "CONFIRMED",
        quotes: ["website"],
        explanation: "Client confirmed a website.",
        origin: "extracted",
      },
      {
        id: "f2",
        category: "Feature",
        status: "CONFIRMED",
        quotes: ["gallery"],
        explanation: "Client confirmed an image gallery.",
        origin: "extracted",
      },
      {
        id: "f3",
        category: "Lead Capture",
        status: "CONFIRMED",
        quotes: ["contact form"],
        explanation: "Client confirmed a contact form.",
        origin: "extracted",
      },
      {
        id: "f4",
        category: "Timeline",
        status: "UNCLEAR",
        quotes: ["ASAP"],
        explanation: "Target date is vague.",
        question: "What concrete date replaces ASAP?",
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
        title: "Build gallery",
        findingIds: ["f2"],
        origin: "extracted",
        completed: false,
      },
      {
        id: "c3",
        title: "Build contact form",
        findingIds: ["f3"],
        origin: "extracted",
        completed: false,
      },
    ],
    questions: [
      {
        id: "q1",
        rank: 1,
        question: "What concrete date replaces ASAP?",
        blockerLevel: "critical",
        rationale: "Schedule",
        findingId: "f4",
        origin: "extracted",
      },
    ],
    upcomingQuestions: [],
    manualVerifications: [],
    contradictions: [],
    milestones: [],
    exclusions: [
      {
        id: "ex1",
        label: "Integrations: No payments",
        rationale: 'Client excluded online payments ("no payments").',
        origin: "user",
      },
    ],
  };
}

describe("Change Request Check & Scope Lock", () => {
  it("stores an immutable snapshot when locking scope so later live edits do not alter the locked snapshot", () => {
    const initial = makeBaseBriefForLock();
    const locked = lockProjectBriefScope(initial, "2026-12-18T10:00:00.000Z");

    expect(locked.lockedScope?.lockedAt).toBe("2026-12-18T10:00:00.000Z");
    expect(locked.lockedScope?.confirmedFindings).toHaveLength(3);
    expect(locked.lockedScope?.checklistTitles).toEqual([
      "Build website",
      "Build gallery",
      "Build contact form",
    ]);
    expect(locked.lockedScope?.exclusions).toHaveLength(1);

    // Mutate/edit live brief afterwards
    const editedLive: EditableBriefState = {
      ...locked,
      findings: [
        ...locked.findings,
        {
          id: "f99",
          category: "Feature",
          status: "CONFIRMED",
          quotes: ["blog"],
          explanation: "Added later by user.",
          origin: "user",
        },
      ],
      checklist: [
        ...locked.checklist,
        {
          id: "c99",
          title: "Build blog",
          findingIds: ["f99"],
          origin: "user",
          completed: false,
        },
      ],
      exclusions: [],
    };

    expect(editedLive.lockedScope?.confirmedFindings).toHaveLength(3);
    expect(editedLive.lockedScope?.checklistTitles).toHaveLength(3);
    expect(editedLive.lockedScope?.exclusions).toHaveLength(1);

    const unlocked = unlockProjectBriefScope(editedLive);
    expect(unlocked.lockedScope).toBeUndefined();
  });

  it("classifies NEW_REQUEST, IN_SCOPE, CONFLICT (exclusion & locked removal), NEEDS_REVIEW, and non-scope messages accurately without changing the brief", async () => {
    const adapter = new MockLlmAdapter();
    const lockedBrief = lockProjectBriefScope(
      makeBaseBriefForLock(),
      "2026-12-18T10:00:00.000Z"
    );

    // 1. "Can you also add a blog?" when blog is not locked -> NEW_REQUEST, brief unchanged
    const blogMsg = "Can you also add a blog?";
    const blogAnalysis = await analyzeClientRequest(blogMsg, adapter);
    const blogResult = classifyChangeRequestAnalysis({
      newMessage: blogMsg,
      analysis: blogAnalysis,
      brief: lockedBrief,
    });
    expect(blogResult.items).toHaveLength(1);
    expect(blogResult.items[0]?.verdict).toBe("NEW_REQUEST");
    expect(blogResult.items[0]?.draftReply).toContain("[price]");
    expect(blogResult.items[0]?.draftReply).toContain("[time]");
    expect(blogResult.items[0]?.draftReply).toContain("2026-12-18");
    expect(lockedBrief.checklist).toHaveLength(3);

    // 2. "We need the contact form" when contact form is locked CONFIRMED -> IN_SCOPE with original quote & lock date
    const contactMsg = "We need the contact form";
    const contactAnalysis = await analyzeClientRequest(contactMsg, adapter);
    const contactResult = classifyChangeRequestAnalysis({
      newMessage: contactMsg,
      analysis: contactAnalysis,
      brief: lockedBrief,
    });
    expect(contactResult.items).toHaveLength(1);
    expect(contactResult.items[0]?.verdict).toBe("IN_SCOPE");
    expect(contactResult.items[0]?.evidenceQuote).toContain("contact form");
    expect(contactResult.items[0]?.lockedAt).toBe("2026-12-18T10:00:00.000Z");

    // 3. "Let's add Stripe payments" when payments were excluded -> CONFLICT with both quotes
    const stripeMsg = "Let's add Stripe payments";
    const stripeAnalysis = await analyzeClientRequest(stripeMsg, adapter);
    const stripeResult = classifyChangeRequestAnalysis({
      newMessage: stripeMsg,
      analysis: stripeAnalysis,
      brief: lockedBrief,
    });
    expect(stripeResult.items.length).toBeGreaterThanOrEqual(1);
    expect(stripeResult.items[0]?.verdict).toBe("CONFLICT");
    expect(stripeResult.items[0]?.evidenceQuote?.toLowerCase()).toContain("no payments");
    expect(stripeResult.items[0]?.draftReply).toContain("no payments");
    expect(stripeResult.items[0]?.draftReply?.toLowerCase()).toContain("stripe");

    // 4. "We don't need a gallery anymore" when gallery is locked CONFIRMED -> CONFLICT or NEEDS_REVIEW, never IN_SCOPE
    const dropGalleryMsg = "We don't need a gallery anymore";
    const dropGalleryAnalysis = await analyzeClientRequest(dropGalleryMsg, adapter);
    const dropGalleryResult = classifyChangeRequestAnalysis({
      newMessage: dropGalleryMsg,
      analysis: dropGalleryAnalysis,
      brief: lockedBrief,
    });
    expect(dropGalleryResult.items.length).toBeGreaterThanOrEqual(1);
    expect(["CONFLICT", "NEEDS_REVIEW"]).toContain(dropGalleryResult.items[0]?.verdict);
    expect(dropGalleryResult.items[0]?.verdict).not.toBe("IN_SCOPE");

    // 5. "Maybe a mobile app later" -> NEEDS_REVIEW, not NEW_REQUEST and not accepted
    const maybeMobileMsg = "Maybe a mobile app later";
    const maybeMobileAnalysis = await analyzeClientRequest(maybeMobileMsg, adapter);
    const maybeMobileResult = classifyChangeRequestAnalysis({
      newMessage: maybeMobileMsg,
      analysis: maybeMobileAnalysis,
      brief: lockedBrief,
    });
    expect(maybeMobileResult.items).toHaveLength(1);
    expect(maybeMobileResult.items[0]?.verdict).toBe("NEEDS_REVIEW");
    expect(lockedBrief.checklist).toHaveLength(3);

    // 6. "Thanks, looks great!" -> no result, no log entry
    const thanksMsg = "Thanks, looks great!";
    const thanksAnalysis = await analyzeClientRequest(thanksMsg, adapter);
    const thanksResult = classifyChangeRequestAnalysis({
      newMessage: thanksMsg,
      analysis: thanksAnalysis,
      brief: lockedBrief,
    });
    expect(thanksResult.items).toHaveLength(0);
    expect(lockedBrief.changeRequests ?? []).toHaveLength(0);
  });

  it("handles Accept into scope, Decline (adding exclusion on CONFLICT), Park for later, duplicate protection, counter, and exports", async () => {
    const adapter = new MockLlmAdapter();
    let brief = lockProjectBriefScope(
      makeBaseBriefForLock(),
      "2026-12-18T10:00:00.000Z"
    );

    // Empty log exports show clear empty placeholder
    const meta = { provider: getProviderPublicInfo("mock") };
    const emptyMd = formatBriefAsMarkdown(brief, meta);
    expect(emptyMd).toContain("## Change requests");
    expect(emptyMd).toContain("No change requests logged since scope lock");

    // 1. Accept into scope with editable title
    const blogAnalysis = await analyzeClientRequest("Can you also add a blog?", adapter);
    const blogCheck = classifyChangeRequestAnalysis({
      newMessage: "Can you also add a blog?",
      analysis: blogAnalysis,
      brief,
    });
    const acceptedRes = applyChangeRequestDecision({
      prevBrief: brief,
      item: blogCheck.items[0]!,
      decision: "accepted",
      customChecklistTitle: "Add CMS blog with RSS feed (Phase 2)",
      nowIso: "2026-12-18T10:15:00.000Z",
    });
    brief = acceptedRes.nextBrief;
    expect(
      brief.checklist.some(
        (c) => c.origin === "user" && c.title === "Add CMS blog with RSS feed (Phase 2)"
      )
    ).toBe(true);
    expect(brief.changeRequests).toHaveLength(1);
    expect(brief.changeRequests?.[0]?.decision).toBe("accepted");

    // 2. Decline a CONFLICT ("We don't need a gallery anymore") -> log + adds exclusion
    const dropMsg = "We don't need a gallery anymore";
    const dropAnalysis = await analyzeClientRequest(dropMsg, adapter);
    const dropCheck = classifyChangeRequestAnalysis({
      newMessage: dropMsg,
      analysis: dropAnalysis,
      brief,
    });
    expect(dropCheck.items[0]?.verdict).toBe("CONFLICT");
    const preDeclineChecklistLen = brief.checklist.length;
    const declinedRes = applyChangeRequestDecision({
      prevBrief: brief,
      item: dropCheck.items[0]!,
      decision: "declined",
      nowIso: "2026-12-18T10:20:00.000Z",
    });
    brief = declinedRes.nextBrief;
    expect(brief.checklist).toHaveLength(preDeclineChecklistLen);
    expect(brief.exclusions.length).toBeGreaterThan(1);
    expect(brief.changeRequests?.[1]?.decision).toBe("declined");

    // 3. Park for later -> parked log entry only
    const maybeAnalysis = await analyzeClientRequest("Maybe a mobile app later", adapter);
    const maybeCheck = classifyChangeRequestAnalysis({
      newMessage: "Maybe a mobile app later",
      analysis: maybeAnalysis,
      brief,
    });
    const parkedRes = applyChangeRequestDecision({
      prevBrief: brief,
      item: maybeCheck.items[0]!,
      decision: "parked",
      nowIso: "2026-12-18T10:25:00.000Z",
    });
    brief = parkedRes.nextBrief;
    expect(brief.changeRequests).toHaveLength(3);
    expect(brief.changeRequests?.[2]?.decision).toBe("parked");

    // 4. Duplicate message check does not create duplicate log entries
    const dupCheck = classifyChangeRequestAnalysis({
      newMessage: "Can you also add a blog?",
      analysis: blogAnalysis,
      brief,
    });
    expect(dupCheck.isDuplicateMessage).toBe(true);
    expect(dupCheck.items).toHaveLength(0);

    // 5. Counter formatting
    expect(formatChangeRequestCounter(brief.changeRequests)).toBe(
      "3 change requests since lock (1 accepted, 1 declined, 1 parked)"
    );

    // 6. Exports (Markdown, DOCX, PDF) include the Change requests section
    const filledMd = formatBriefAsMarkdown(brief, meta);
    expect(filledMd).toContain("## Change requests");
    expect(filledMd).toContain("Add CMS blog with RSS feed (Phase 2)");
    expect(filledMd).toContain("accepted");
    expect(filledMd).toContain("declined");
    expect(filledMd).toContain("parked");

    const docxBlob = await createConfirmedBriefDocxBlob(brief, meta);
    expect(docxBlob.size).toBeGreaterThan(1000);
    const pdfBlob = await createConfirmedBriefPdfBlob(brief, meta);
    const pdfText = await pdfBlob.text();
    expect(pdfText).toContain("Change requests");
  });

  it("collapses full-sentence negated locked deliverables into a single CONFLICT card and never emits IN_SCOPE", () => {
    const locked = lockProjectBriefScope(
      makeBaseBriefForLock(),
      "2026-12-18T10:00:00.000Z"
    );

    // Simulate cloud/LLM analyzer returning a full negated sentence quote as UNCLEAR/CONFIRMED
    const fullSentenceAnalysis = {
      projectTitle: "Scope Removal Check",
      summary: "Client states gallery is no longer needed.",
      findings: [
        {
          id: "f_neg_1",
          category: "Feature",
          status: "UNCLEAR" as const,
          quotes: ["We don't need a gallery anymore"],
          explanation: "Gallery may no longer be wanted.",
          flaggedForReview: true,
          reviewReason: "Quoted phrase was excluded/negated by the client.",
          origin: "extracted" as const,
        },
      ],
      checklist: [],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [],
      sourceType: "text" as const,
      isDraft: true as const,
      requiresManualReview: true as const,
      warnings: [],
      provider: getProviderPublicInfo("gemini"),
    };

    const res = classifyChangeRequestAnalysis({
      newMessage: "We don't need a gallery anymore",
      analysis: fullSentenceAnalysis,
      brief: locked,
    });

    // Must produce ONLY ONE card (CONFLICT) and NEVER a second false IN_SCOPE card
    expect(res.items).toHaveLength(1);
    expect(res.items[0]?.verdict).toBe("CONFLICT");
    expect(res.items.some((i) => i.verdict === "IN_SCOPE")).toBe(false);
  });
});
