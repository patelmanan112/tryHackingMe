import { z } from "zod";
import type { ProviderPublicInfo } from "./providerInfo.js";

export const FindingStatusSchema = z.enum(["CONFIRMED", "UNCLEAR", "MISSING"]);
export type FindingStatus = z.infer<typeof FindingStatusSchema>;

export const OriginSchema = z.enum(["extracted", "user"]);
export type ItemOrigin = z.infer<typeof OriginSchema>;

export const BlockerLevelSchema = z.enum(["critical", "high", "medium", "low"]);
export type BlockerLevel = z.infer<typeof BlockerLevelSchema>;

const optionalNonEmptyString = z.preprocess(
  (val) => {
    if (val === null || val === undefined) return undefined;
    if (typeof val === "string" && val.trim() === "") return undefined;
    return val;
  },
  z.string().trim().min(1).optional()
);

export const FindingSchema = z
  .object({
    id: z.string().trim().min(1, "Finding ID is required"),
    category: z.string().trim().min(1, "Category is required"),
    status: FindingStatusSchema,
    quotes: z.array(z.string().min(1, "Quotes cannot be empty strings")),
    explanation: z.string().trim().min(1, "Explanation is required"),
    question: optionalNonEmptyString,
    origin: OriginSchema.default("extracted"),
    flaggedForReview: z.boolean().optional(),
    reviewReason: optionalNonEmptyString,
  })
  .superRefine((finding, ctx) => {
    if (finding.status === "CONFIRMED" && finding.quotes.length < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quotes"],
        message: "CONFIRMED findings must include at least one exact quote.",
      });
    }
    if (
      finding.status === "UNCLEAR" &&
      finding.quotes.length < 1 &&
      !finding.flaggedForReview
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quotes"],
        message:
          "UNCLEAR findings must quote every relevant passage unless flagged for review.",
      });
    }
    if (finding.status === "MISSING" && finding.quotes.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quotes"],
        message: "MISSING findings must not include quotes.",
      });
    }
  });

export type Finding = z.infer<typeof FindingSchema>;

export const ChecklistItemSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  findingIds: z.array(z.string().trim().min(1)),
  origin: OriginSchema.default("extracted"),
  completed: z.boolean().default(false),
});

export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const RankedQuestionSchema = z.object({
  id: z.string().trim().min(1),
  rank: z.number().int().min(1),
  question: z.string().trim().min(1),
  blockerLevel: BlockerLevelSchema,
  rationale: z.string().trim().min(1),
  findingId: optionalNonEmptyString,
  origin: OriginSchema.default("extracted"),
});

export type RankedQuestion = z.infer<typeof RankedQuestionSchema>;

export const UpcomingQuestionSchema = z.object({
  id: z.string().trim().min(1),
  phase: z.string().trim().min(1),
  question: z.string().trim().min(1),
  triggerCondition: z.string().trim().min(1),
  origin: OriginSchema.default("extracted"),
});

export type UpcomingQuestion = z.infer<typeof UpcomingQuestionSchema>;

export const ManualVerificationItemSchema = z.object({
  id: z.string().trim().min(1),
  kind: z.enum(["verify", "action"]).default("verify"),
  title: z.string().trim().min(1),
  rationale: z.string().trim().min(1),
  relatedFindingId: optionalNonEmptyString,
  completed: z.boolean().default(false),
  origin: OriginSchema.default("extracted"),
});

export type ManualVerificationItem = z.infer<
  typeof ManualVerificationItemSchema
>;

export const ContradictionSeveritySchema = z.enum(["critical", "high", "medium"]);
export type ContradictionSeverity = z.infer<typeof ContradictionSeveritySchema>;

export const ContradictionFlagSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  severity: ContradictionSeveritySchema,
  category: z.string().trim().min(1),
  explanation: z.string().trim().min(1),
  quotes: z.array(z.string().min(1)).default([]),
  recommendation: z.string().trim().min(1),
  origin: OriginSchema.default("extracted"),
});

export type ContradictionFlag = z.infer<typeof ContradictionFlagSchema>;

export const SourceTypeSchema = z.enum(["text", "audio"]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const BLOCKER_WEIGHT: Record<BlockerLevel, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function validateFindingsChecklistAndQuestions(
  data: {
    findings: Finding[];
    checklist: ChecklistItem[];
    questions: RankedQuestion[];
  },
  ctx: z.RefinementCtx,
  options: { requireExtractedOrigin: boolean }
) {
  const findingMap = new Map<string, Finding>();
  for (let i = 0; i < data.findings.length; i++) {
    const f = data.findings[i]!;
    if (findingMap.has(f.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["findings", i, "id"],
        message: `Duplicate finding ID "${f.id}".`,
      });
    }
    findingMap.set(f.id, f);
    if (options.requireExtractedOrigin && f.origin !== "extracted") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["findings", i, "origin"],
        message: "Model-generated findings must have origin 'extracted'.",
      });
    }
  }

  for (let i = 0; i < data.checklist.length; i++) {
    const item = data.checklist[i]!;
    if (item.origin === "extracted" && item.findingIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["checklist", i, "findingIds"],
        message: "Extracted checklist items must reference at least one CONFIRMED finding ID.",
      });
    }
    for (const refId of item.findingIds) {
      const target = findingMap.get(refId);
      if (!target) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checklist", i, "findingIds"],
          message: `Checklist item references unknown finding ID "${refId}".`,
        });
      } else if (target.status !== "CONFIRMED") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["checklist", i, "findingIds"],
          message: `Checklist item "${item.id}" references non-CONFIRMED finding "${refId}" (${target.status}).`,
        });
      }
    }
  }

  const seenRanks = new Set<number>();
  for (let i = 0; i < data.questions.length; i++) {
    const q = data.questions[i]!;
    if (seenRanks.has(q.rank)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["questions", i, "rank"],
        message: `Duplicate question rank ${q.rank}.`,
      });
    }
    seenRanks.add(q.rank);

    if (q.findingId && !findingMap.has(q.findingId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["questions", i, "findingId"],
        message: `Question references unknown finding ID "${q.findingId}".`,
      });
    }

    if (i > 0) {
      const prev = data.questions[i - 1]!;
      if (q.rank <= prev.rank) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["questions", i, "rank"],
          message: "Questions must be ordered by ascending rank (most blocking first).",
        });
      }
      if (BLOCKER_WEIGHT[q.blockerLevel] > BLOCKER_WEIGHT[prev.blockerLevel]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["questions", i, "blockerLevel"],
          message:
            "Questions must be ranked in descending blocker severity (highest blockers first).",
        });
      }
    }
  }
}

export const RawLlmExtractionSchema = z
  .object({
    projectTitle: z.string().trim().min(1, "Project title is required"),
    summary: z.string().trim().min(1, "Summary is required"),
    findings: z.array(FindingSchema).min(1, "At least one finding is required"),
    checklist: z.array(ChecklistItemSchema),
    questions: z.array(RankedQuestionSchema),
    upcomingQuestions: z.array(UpcomingQuestionSchema).default([]),
    manualVerifications: z.array(ManualVerificationItemSchema).default([]),
    contradictions: z.array(ContradictionFlagSchema).default([]),
  })
  .superRefine((data, ctx) => {
    validateFindingsChecklistAndQuestions(data, ctx, {
      requireExtractedOrigin: true,
    });
  });

export type RawLlmExtraction = z.infer<typeof RawLlmExtractionSchema>;

export const AnalyzedBriefSchema = z
  .object({
    projectTitle: z.string().trim().min(1),
    summary: z.string().trim().min(1),
    findings: z.array(FindingSchema).min(1),
    checklist: z.array(ChecklistItemSchema),
    questions: z.array(RankedQuestionSchema),
    upcomingQuestions: z.array(UpcomingQuestionSchema).default([]),
    manualVerifications: z.array(ManualVerificationItemSchema).default([]),
    contradictions: z.array(ContradictionFlagSchema).default([]),
    sourceType: SourceTypeSchema.default("text"),
    transcript: z.string().optional(),
    isDraft: z.literal(true),
    requiresManualReview: z.literal(true),
    warnings: z.array(z.string()),
    provider: z.object({
      id: z.enum(["mock", "openai", "gemini", "anthropic"]),
      name: z.string(),
      isExternal: z.boolean(),
      retentionNotice: z.string(),
    }) satisfies z.ZodType<ProviderPublicInfo>,
  })
  .superRefine((data, ctx) => {
    validateFindingsChecklistAndQuestions(data, ctx, {
      requireExtractedOrigin: false,
    });
  });

export type AnalyzedBrief = z.infer<typeof AnalyzedBriefSchema>;

export const MAX_REQUEST_CHARS_DEFAULT = 10000;
export const MAX_AUDIO_BYTES_DEFAULT = 10 * 1024 * 1024; // 10 MB

export const AnalysisStrategySchema = z.enum([
  "local-first",
  "gemini-first",
  "local-only",
]);
export type AnalysisStrategy = z.infer<typeof AnalysisStrategySchema>;

export function createAnalyzeInputSchema(maxChars = MAX_REQUEST_CHARS_DEFAULT) {
  return z.object({
    text: z
      .string({ required_error: "Request text is required." })
      .transform((val) => val.replace(/\r\n/g, "\n"))
      .refine((val) => val.trim().length > 0, {
        message: "Please paste a client request before analyzing.",
      })
      .refine((val) => val.length <= maxChars, {
        message: `Request exceeds the ${maxChars.toLocaleString()} character limit.`,
      }),
    strategy: AnalysisStrategySchema.optional(),
  });
}

export const AnalyzeInputSchema = createAnalyzeInputSchema();
export type AnalyzeInput = z.infer<typeof AnalyzeInputSchema>;

export const MISSING_EVIDENCE_PLACEHOLDER = "To be confirmed";
