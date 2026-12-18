import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { getProviderPublicInfo } from "../shared/providerInfo.js";
import { AppHeader } from "../client/src/components/AppHeader.js";
import { ScopeClarityMeter } from "../client/src/components/ScopeClarityMeter.js";
import { ScopeDiffPanel } from "../client/src/components/ScopeDiffPanel.js";
import { ChangeRequestPanel } from "../client/src/components/ChangeRequestPanel.js";
import { BriefSessionProvider } from "../client/src/context/BriefSessionContext.js";
import { HistoryClearAllControl } from "../client/src/pages/HistoryPage.js";
import { BriefEditor } from "../client/src/components/BriefEditor.js";
import { BackendWakeBanner, IntakePage } from "../client/src/pages/IntakePage.js";
import { ProjectBriefPage } from "../client/src/pages/ProjectBriefPage.js";
import {
  clearAllClarificationSnapshots,
  removeClarificationSnapshotForProject,
} from "../client/src/utils/clarificationLink.js";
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

  it("Bug 4, 5, 6 UI: guest ScopeDiffPanel uses tokenized form URL, ProjectBriefPage updates outdated copy and explains return-link paste, and IntakePage adapts labels/privacy copy for configured provider", () => {
    const sampleBrief: EditableBriefState = {
      projectTitle: "Test Project",
      titleEditedByUser: false,
      summary: "Summary",
      summaryEditedByUser: false,
      sourceType: "text",
      findings: [
        {
          id: "f1",
          category: "Deliverable",
          status: "CONFIRMED",
          quotes: ["website"],
          explanation: "Website confirmed.",
          origin: "extracted",
        },
      ],
      checklist: [],
      questions: [
        {
          id: "q1",
          rank: 1,
          question: "Target launch date?",
          blockerLevel: "high",
          rationale: "Schedule",
          origin: "extracted",
        },
      ],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [],
      milestones: [],
      exclusions: [],
    };

    // Bug 4: guest client form button must embed portable #s= fragment token (not sent in HTTP URLs)
    const scopeDiffHtml = renderToStaticMarkup(
      createElement(ScopeDiffPanel, {
        projectId: "proj_guest_1",
        originalMessage: "Build a website",
        brief: sampleBrief,
        scopeDiffs: [],
        onImportReply: () => ({ ok: true }),
      })
    );
    expect(scopeDiffHtml).toMatch(/href="\/client-answer\/proj_guest_1#s=/);

    // Bug 5: ProjectBriefPage missing-project state must not claim "strictly in memory"
    // and when ?r= is present, must explain how to paste the reply into the open project without reloading
    const missingWithReturnHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/project/proj_guest_1?r=test_reply_token"] },
        createElement(
          BriefSessionProvider,
          null,
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: "/project/:projectId",
              element: createElement(ProjectBriefPage),
            })
          )
        )
      )
    );
    expect(missingWithReturnHtml).not.toContain("strictly in memory");
    expect(missingWithReturnHtml.toLowerCase()).toContain("enter answers");
    expect(missingWithReturnHtml.toLowerCase()).toContain("without reloading");

    // Bug 6: IntakePage UI labels & privacy copy match configured non-Gemini external provider (OpenAI)
    const prevWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = {
        __BRIEFREADY_PROVIDER__: getProviderPublicInfo("openai"),
        location: { origin: "http://localhost:5173", pathname: "/" },
        addEventListener: () => {},
        removeEventListener: () => {},
      };
      const intakeHtml = renderToStaticMarkup(
        createElement(
          MemoryRouter,
          null,
          createElement(
            BriefSessionProvider,
            null,
            createElement(IntakePage)
          )
        )
      );
      expect(intakeHtml).toContain("OpenAI");
      expect(intakeHtml).not.toContain("Local → Gemini");
      expect(intakeHtml).not.toContain("Gemini engines send text or audio to Google");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });

  it("Bug 4 & 8: snapshot cleanup deletes saved project/session keys and HistoryClearAllControl requires confirmation", () => {
    const data = new Map<string, string>([
      ["briefready_clarify_snap_p1", "{}"],
      ["briefready_pending_reply_p1", "{}"],
      ["briefready_clarify_snap_p2", "{}"],
      ["unrelated_key", "keep"],
    ]);
    const mockStorage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
      removeItem: (k: string) => {
        data.delete(k);
      },
      get length() {
        return data.size;
      },
      key: (i: number) => Array.from(data.keys())[i] ?? null,
    };

    removeClarificationSnapshotForProject("p1", mockStorage);
    expect(data.has("briefready_clarify_snap_p1")).toBe(false);
    expect(data.has("briefready_pending_reply_p1")).toBe(false);
    expect(data.has("briefready_clarify_snap_p2")).toBe(true);

    clearAllClarificationSnapshots(mockStorage);
    expect(data.has("briefready_clarify_snap_p2")).toBe(false);
    expect(data.get("unrelated_key")).toBe("keep");

    const initialHtml = renderToStaticMarkup(
      createElement(HistoryClearAllControl, {
        projectCount: 3,
        onConfirmClear: () => {},
      })
    );
    expect(initialHtml).toContain("Clear all");
    expect(initialHtml).not.toContain("Confirm clear all");

    const confirmHtml = renderToStaticMarkup(
      createElement(HistoryClearAllControl, {
        projectCount: 3,
        initialConfirming: true,
        onConfirmClear: () => {},
      })
    );
    expect(confirmHtml).toContain("Clear all 3 projects?");
    expect(confirmHtml).toContain("Confirm clear all");
    expect(confirmHtml).toContain("Cancel");
  });

  it("renders pending answer review cards without applying changes to clarity meter until human clicks", () => {
    const briefWithPending: EditableBriefState = {
      projectTitle: "Online Store",
      titleEditedByUser: false,
      summary: "Needs checkout rules.",
      summaryEditedByUser: false,
      sourceType: "text",
      findings: [
        {
          id: "f1",
          category: "Catalog & Order Rules",
          status: "UNCLEAR",
          quotes: ["online store"],
          explanation: "SKU rules unclear.",
          question: "Do you need shipping rates or online payments?",
          origin: "extracted",
        },
      ],
      checklist: [],
      questions: [
        {
          id: "q1",
          rank: 1,
          question: "Do you need shipping rates or online payments?",
          blockerLevel: "high",
          rationale: "Scope",
          findingId: "f1",
          origin: "extracted",
        },
      ],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [],
      milestones: [],
      exclusions: [],
      pendingAnswerReviews: [
        {
          id: "rev_1",
          replyId: "rep_1",
          questionId: "q1",
          findingId: "f1",
          findingCategory: "Catalog & Order Rules",
          question: "Do you need shipping rates or online payments?",
          clientAnswer: "We don't want online payments",
          clientName: "Sam",
          respondedAt: "2026-12-18T03:00:00.000Z",
          suggestedKind: "refusal",
          status: "pending",
        },
      ],
    };

    // Clarity meter must still show 0 Confirmed, 1 Unclear, and note 1 answer awaiting review
    const meterHtml = renderToStaticMarkup(
      createElement(ScopeClarityMeter, {
        findings: briefWithPending.findings,
        provider: getProviderPublicInfo("mock"),
        questionCount: briefWithPending.questions.length,
        pendingReviewCount: 1,
      })
    );
    expect(meterHtml).toContain("0 Confirmed");
    expect(meterHtml).toContain("1 Unclear");
    expect(meterHtml).toContain("1 answer awaiting review");

    // ScopeDiffPanel shows review card with exact quote, Looks like badge, and 3 buttons
    const panelHtml = renderToStaticMarkup(
      createElement(ScopeDiffPanel, {
        projectId: "proj_review_1",
        originalMessage: "Build an online store",
        brief: briefWithPending,
        scopeDiffs: [],
        onImportReply: () => ({ ok: true }),
        onDecidePendingAnswer: () => {},
      })
    );
    expect(panelHtml).toContain("We don&#x27;t want online payments");
    expect(panelHtml).toContain("Looks like: refusal");
    expect(panelHtml).toContain("Confirm");
    expect(panelHtml).toContain("Exclude");
    expect(panelHtml).toContain("Keep open");

    // Unsure/mixed answer ("No, only digital downloads") must visibly prompt the team to enter confirmed wording
    const mixedPanelHtml = renderToStaticMarkup(
      createElement(ScopeDiffPanel, {
        projectId: "proj_review_2",
        originalMessage: "Build an online store",
        brief: {
          ...briefWithPending,
          pendingAnswerReviews: [
            {
              ...briefWithPending.pendingAnswerReviews![0]!,
              clientAnswer: "No, only digital downloads",
              suggestedKind: "unsure",
            },
          ],
        },
        scopeDiffs: [],
        onImportReply: () => ({ ok: true }),
        onDecidePendingAnswer: () => {},
      })
    );
    expect(mixedPanelHtml).not.toContain("sr-only");
    expect(mixedPanelHtml).toContain("Digital downloads only");
  });

  it("renders ChangeRequestPanel with Scope locked banner, counter, privacy notice, and decision buttons", () => {
    const lockedBrief: EditableBriefState = {
      projectTitle: "Studio Site",
      titleEditedByUser: false,
      summary: "Summary",
      summaryEditedByUser: false,
      sourceType: "text",
      findings: [
        {
          id: "f1",
          category: "Core Deliverable",
          status: "CONFIRMED",
          quotes: ["website"],
          explanation: "Website confirmed.",
          origin: "extracted",
        },
      ],
      checklist: [],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [],
      milestones: [],
      exclusions: [],
      lockedScope: {
        lockedAt: "2026-12-18T10:00:00.000Z",
        confirmedFindings: [
          { id: "f1", category: "Core Deliverable", quotes: ["website"] },
        ],
        checklistTitles: ["Build website"],
        exclusions: [],
      },
      changeRequests: [],
    };

    const html = renderToStaticMarkup(
      createElement(ChangeRequestPanel, {
        brief: lockedBrief,
        provider: getProviderPublicInfo("mock"),
        strategy: "local-first",
        isChecking: false,
        pendingCandidates: [
          {
            id: "cand_1",
            detectedAt: "2026-12-18T10:05:00.000Z",
            clientMessage: "Can you also add a blog?",
            clientWords: "Can you also add a blog?",
            clientQuote: "blog",
            category: "Feature",
            verdict: "NEW_REQUEST",
            lockedAt: "2026-12-18T10:00:00.000Z",
            defaultChecklistTitle: "Add Feature: blog",
            draftReply:
              'Hi — adding "blog" was not part of the agreed scope locked on 2026-12-18. I can scope and quote this separately at [price] over [time].',
          },
        ],
        statusMessage: null,
        onLockScope: () => {},
        onUnlockScope: () => {},
        onCheckMessage: async () => {},
        onDecideCandidate: () => {},
      })
    );

    expect(html).toContain("Scope locked on");
    expect(html).toContain("0 change requests since lock (0 accepted, 0 declined, 0 parked)");
    expect(html).toContain("Remove passwords and secrets");
    expect(html).toContain("Check against scope");
    expect(html).toContain("NEW_REQUEST");
    expect(html).toContain("Accept into scope");
    expect(html).toContain("Decline");
    expect(html).toContain("Park for later");
    expect(html).toContain("[price]");
    expect(html).toContain("[time]");
  });

  it("uses responsive mobile nav wrapping on AppHeader, includes #s= on signed-in Open Client Form, and shows cumulative Scope Diff", () => {
    const headerHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(BriefSessionProvider, null, createElement(AppHeader))
      )
    );
    expect(headerHtml).toContain("flex-wrap");
    expect(headerHtml).toContain("md:h-16");

    const signedInDiffHtml = renderToStaticMarkup(
      createElement(ScopeDiffPanel, {
        projectId: "proj_signed_1",
        originalMessage: "Build a website",
        brief: {
          projectTitle: "Studio Site",
          titleEditedByUser: false,
          summary: "Summary",
          summaryEditedByUser: false,
          sourceType: "text",
          findings: [
            {
              id: "f1",
              category: "Deliverable",
              status: "CONFIRMED",
              quotes: ["website"],
              explanation: "Website confirmed.",
              origin: "extracted",
            },
          ],
          checklist: [],
          questions: [],
          upcomingQuestions: [],
          manualVerifications: [],
          contradictions: [],
          milestones: [],
          exclusions: [],
        },
        canPersistSnapshot: true,
        scopeDiffs: [
          {
            id: "d1",
            appliedAt: "2026-12-18T10:01:00.000Z",
            decision: "confirm",
            clientAnswer: "Launch June 1",
            beforeClarityPct: 50,
            afterClarityPct: 60,
            resolvedFindings: [
              {
                findingId: "f2",
                category: "Timeline",
                previousStatus: "UNCLEAR",
                newStatus: "CONFIRMED",
                answer: "Launch June 1",
              },
            ],
            addedChecklistTitles: ["Confirm & implement Timeline: Launch June 1"],
            clearedQuestionCount: 1,
          },
          {
            id: "d2",
            appliedAt: "2026-12-18T10:02:00.000Z",
            decision: "keep_open",
            clientAnswer: "Partner deciding on copy",
            beforeClarityPct: 60,
            afterClarityPct: 60,
            resolvedFindings: [],
            addedChecklistTitles: [],
            clearedQuestionCount: 0,
          },
        ],
        onImportReply: () => ({ ok: true }),
      })
    );

    // Even when signed in, Open Client Form includes #s= portable fragment for cross-device use
    expect(signedInDiffHtml).toMatch(/href="\/client-answer\/proj_signed_1#s=/);
    // Cumulative clarity reflects 50% -> 60% and +1 checklist item across both decisions
    expect(signedInDiffHtml).toContain("Clarity: 50% → 60%");
    expect(signedInDiffHtml).toContain("+1 checklist item(s) added");
    expect(signedInDiffHtml).toContain("Earlier decisions in this session:");

    // Mobile Register link has accessible aria-label="Register"
    expect(headerHtml).toContain('aria-label="Register"');
  });

  it("renders Render cold-start BackendWakeBanner with polite live region and BriefEditor ARIA tabpanel semantics", () => {
    const wakingHtml = renderToStaticMarkup(
      createElement(BackendWakeBanner, { status: "waking" })
    );
    expect(wakingHtml).toContain('role="status"');
    expect(wakingHtml).toContain('aria-live="polite"');
    expect(wakingHtml).toContain("25 to 50 seconds");

    const readyHtml = renderToStaticMarkup(
      createElement(BackendWakeBanner, { status: "ready" })
    );
    expect(readyHtml).toBe("");

    const editorBrief: EditableBriefState = {
      projectTitle: "Bakery Store",
      titleEditedByUser: false,
      summary: "20 products with Razorpay.",
      summaryEditedByUser: false,
      sourceType: "text",
      findings: [],
      checklist: [],
      questions: [],
      upcomingQuestions: [],
      manualVerifications: [],
      contradictions: [],
      milestones: [],
      exclusions: [],
    };
    const editorHtml = renderToStaticMarkup(
      createElement(BriefEditor, {
        brief: editorBrief,
        provider: getProviderPublicInfo("mock"),
        onUpdateTitle: () => {},
        onUpdateSummary: () => {},
        onToggleChecklistItem: () => {},
        onUpdateChecklistTitle: () => {},
        onAddChecklistItem: () => {},
        onSelectFinding: () => {},
        onUpdateQuestion: () => {},
        onAddQuestion: () => {},
        onMoveQuestion: () => {},
        onUpdateUpcomingQuestion: () => {},
        onAddUpcomingQuestion: () => {},
        onToggleManualVerification: () => {},
        onUpdateManualVerification: () => {},
        onAddManualVerification: () => {},
        onAddMilestone: () => {},
        onRemoveMilestone: () => {},
        onAddExclusion: () => {},
        onRemoveExclusion: () => {},
      })
    );
    expect(editorHtml).toContain('aria-controls="brief-tabpanel-questions"');
    expect(editorHtml).toContain('role="tabpanel"');
    expect(editorHtml).toContain('aria-labelledby="brief-tab-questions"');
  });
});
