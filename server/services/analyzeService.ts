import {
  AnalyzedBriefSchema,
  MAX_REQUEST_CHARS_DEFAULT,
  RawLlmExtractionSchema,
  type AnalyzedBrief,
  type RawLlmExtraction,
  type SourceType,
} from "../../shared/schema.js";
import {
  ProviderConfigurationError,
  ProviderUpstreamError,
  type LlmAdapter,
  type TranscribeOptions,
} from "../adapters/types.js";
import { verifyAndReconcileExtraction } from "../validation/quoteChecker.js";

export class MalformedModelOutputError extends Error {
  readonly code = "MALFORMED_MODEL_OUTPUT";
  readonly attempts: number;
  readonly validationSummary: string;

  constructor(attempts: number, validationSummary: string) {
    super(
      `The model returned malformed output on ${attempts} consecutive attempt(s). Please try again.`
    );
    this.name = "MalformedModelOutputError";
    this.attempts = attempts;
    this.validationSummary = validationSummary;
  }
}

function stripOptionalJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch?.[1]?.trim() ?? trimmed;
}

function parseAndValidateRawExtraction(
  rawText: string
): { ok: true; data: RawLlmExtraction } | { ok: false; reason: string } {
  const cleaned = stripOptionalJsonFence(rawText);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { ok: false, reason: "Response was not valid JSON." };
  }

  const result = RawLlmExtractionSchema.safeParse(parsed);
  if (!result.success) {
    const issueSummary = result.error.issues
      .slice(0, 4)
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    return {
      ok: false,
      reason: `Schema validation failed (${issueSummary}).`,
    };
  }

  return { ok: true, data: result.data };
}

function isFallbackEligibleError(error: unknown): boolean {
  if (error instanceof ProviderUpstreamError) {
    // 422 means user uploaded silent/unintelligible audio; don't mask validation error
    return error.statusCode !== 422 /* v2 */;
  }
  return (
    error instanceof ProviderConfigurationError ||
    error instanceof MalformedModelOutputError
  );
}

function summarizeProviderFailure(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message.slice(0, 180);
  }
  return "Upstream provider temporarily unavailable";
}

async function runExtractionWithAdapter(
  inputText: string,
  adapter: LlmAdapter,
  meta: { sourceType?: SourceType; transcript?: string }
): Promise<AnalyzedBrief> {
  const maxAttempts = 2; // Initial attempt + 1 retry on malformed output
  let lastErrorReason = "Unknown validation error.";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const rawOutput = await adapter.extractFindings(
      inputText,
      attempt > 1 ? { retryError: lastErrorReason } : undefined
    );

    const parsed = parseAndValidateRawExtraction(rawOutput);
    if (!parsed.ok) {
      lastErrorReason = parsed.reason;
      if (attempt < maxAttempts) {
        continue;
      }
      throw new MalformedModelOutputError(maxAttempts, lastErrorReason);
    }

    const reconciled = verifyAndReconcileExtraction(parsed.data, inputText);

    const brief: AnalyzedBrief = {
      projectTitle: parsed.data.projectTitle,
      summary: parsed.data.summary,
      findings: reconciled.findings,
      checklist: reconciled.checklist,
      questions: reconciled.questions,
      upcomingQuestions: reconciled.upcomingQuestions,
      manualVerifications: reconciled.manualVerifications,
      sourceType: meta.sourceType ?? "text",
      transcript: meta.transcript,
      isDraft: true,
      requiresManualReview: true,
      warnings: reconciled.warnings,
      provider: adapter.info,
    };

    return AnalyzedBriefSchema.parse(brief);
  }

  throw new MalformedModelOutputError(maxAttempts, lastErrorReason);
}

export async function analyzeClientRequest(
  inputText: string,
  adapter: LlmAdapter,
  meta: {
    sourceType?: SourceType;
    transcript?: string;
    fallbackAdapter?: LlmAdapter;
  } = {}
): Promise<AnalyzedBrief> {
  try {
    return await runExtractionWithAdapter(inputText, adapter, meta);
  } catch (error) {
    const fallback = meta.fallbackAdapter;
    if (!fallback || !isFallbackEligibleError(error)) {
      throw error;
    }

    console.warn(
      `[analyze] fallback_activated primary=${adapter.info.id} fallback=${fallback.info.id}`
    );

    const fallbackBrief = await runExtractionWithAdapter(
      inputText,
      fallback,
      meta
    );

    const reason = summarizeProviderFailure(error);
    return AnalyzedBriefSchema.parse({
      ...fallbackBrief,
      warnings: [
        `${adapter.info.name} was unavailable (${reason}). Switched to ${fallback.info.name} to extract findings and major blocking questions from your text.`,
        ...fallbackBrief.warnings,
      ],
      provider: {
        ...fallback.info,
        name: `Local Analyzer (Fallback from ${adapter.info.name})`,
      },
    });
  }
}

export async function analyzeAudioRequest(
  audioBuffer: Buffer,
  mimeType: string,
  adapter: LlmAdapter,
  options?: TranscribeOptions & {
    maxTranscriptChars?: number;
    fallbackAdapter?: LlmAdapter;
  }
): Promise<AnalyzedBrief> {
  if (!adapter.transcribeAudio) {
    throw new ProviderUpstreamError(
      `Provider "${adapter.info.name}" does not support direct audio transcription. Switch to Gemini, OpenAI, or Mock.`,
      501
    );
  }

  let rawTranscript: string;
  let activeAdapter = adapter;
  let transcriptionFallbackNotice: string | null = null;

  try {
    rawTranscript = await adapter.transcribeAudio(audioBuffer, mimeType, options);
  } catch (error) {
    const fallback = options?.fallbackAdapter;
    if (
      !fallback ||
      !fallback.transcribeAudio ||
      !isFallbackEligibleError(error)
    ) {
      throw error;
    }

    console.warn(
      `[analyze] audio_fallback_activated primary=${adapter.info.id} fallback=${fallback.info.id}`
    );

    rawTranscript = await fallback.transcribeAudio(audioBuffer, mimeType, options);
    activeAdapter = fallback;
    const reason = summarizeProviderFailure(error);
    transcriptionFallbackNotice = `${adapter.info.name} audio transcription was unavailable (${reason}). Used local fallback transcription and question generation.`;
  }

  const normalized = rawTranscript.replace(/\r\n/g, "\n").trim();

  if (!normalized) {
    throw new ProviderUpstreamError(
      "Transcription produced empty text. Please try a clearer audio recording.",
      422
    );
  }

  const maxChars = options?.maxTranscriptChars ?? MAX_REQUEST_CHARS_DEFAULT;
  const boundedTranscript =
    normalized.length > maxChars ? normalized.slice(0, maxChars) : normalized;

  const brief = await analyzeClientRequest(boundedTranscript, activeAdapter, {
    sourceType: "audio",
    transcript: boundedTranscript,
    fallbackAdapter:
      activeAdapter === adapter ? options?.fallbackAdapter : undefined,
  });

  if (transcriptionFallbackNotice) {
    brief.warnings.unshift(transcriptionFallbackNotice);
    brief.provider = {
      ...activeAdapter.info,
      name: `Local Analyzer (Fallback from ${adapter.info.name})`,
    };
  }

  if (normalized.length > maxChars) {
    brief.warnings.push(
      `Call transcript exceeded ${maxChars.toLocaleString()} characters and was truncated before extraction.`
    );
  }

  return AnalyzedBriefSchema.parse(brief);
}
