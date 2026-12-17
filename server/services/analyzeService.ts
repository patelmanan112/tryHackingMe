import {
  AnalyzedBriefSchema,
  MAX_REQUEST_CHARS_DEFAULT,
  RawLlmExtractionSchema,
  type AnalysisStrategy,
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
    return error.statusCode !== 422;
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

function getLocalEscalationReason(brief: AnalyzedBrief): string | null {
  const confirmedCount = brief.findings.filter(
    (f) => f.status === "CONFIRMED"
  ).length;
  if (confirmedCount === 0) {
    return "Local model could not confirm concrete deliverables from this wording";
  }
  if (
    brief.findings.some(
      (f) => f.category === "Core Deliverable" && f.status === "UNCLEAR"
    )
  ) {
    return "Local model hit its fallback rule on unusual phrasing";
  }
  if (
    brief.questions.length === 0 &&
    brief.findings.some((f) => f.status !== "MISSING")
  ) {
    return "Local model produced no clarifying questions";
  }
  return null;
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
      contradictions: reconciled.contradictions,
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
    strategy?: AnalysisStrategy;
    fallbackAdapter?: LlmAdapter;
    geminiAdapter?: LlmAdapter;
  } = {}
): Promise<AnalyzedBrief> {
  // Strategy 1: Local model first -> escalate to Gemini if local fails or can't extract clear scope
  if (meta.strategy === "local-first") {
    let localBrief: AnalyzedBrief | null = null;
    let escalationReason: string | null = null;

    try {
      localBrief = await runExtractionWithAdapter(inputText, adapter, meta);
      escalationReason = getLocalEscalationReason(localBrief);
      if (!escalationReason) {
        return localBrief;
      }
    } catch (error) {
      escalationReason = summarizeProviderFailure(error);
    }

    const cloudProvider = meta.geminiAdapter;
    if (!cloudProvider) {
      if (localBrief) return localBrief;
      throw new ProviderUpstreamError(
        `Local model failed (${escalationReason}) and no external backup provider is configured.`,
        502
      );
    }

    console.warn(
      `[analyze] local_escalate_to_cloud primary=${adapter.info.id} target=${cloudProvider.info.id}`
    );

    try {
      const cloudBrief = await runExtractionWithAdapter(
        inputText,
        cloudProvider,
        meta
      );
      const responseLabel =
        cloudProvider.info.id === "gemini" ? "Gemini" : cloudProvider.info.name;
      return AnalyzedBriefSchema.parse({
        ...cloudBrief,
        warnings: [
          `Local server checked first (${escalationReason}), so this request escalated to ${cloudProvider.info.name}. This response is ${responseLabel}-based.`,
          ...cloudBrief.warnings,
        ],
      });
    } catch (cloudError) {
      if (localBrief) {
        return AnalyzedBriefSchema.parse({
          ...localBrief,
          warnings: [
            `Tried local server first (${escalationReason}); ${cloudProvider.info.name} escalation was unavailable (${summarizeProviderFailure(cloudError)}), so returning local server analysis.`,
            ...localBrief.warnings,
          ],
        });
      }
      throw cloudError;
    }
  }

  // Strategy 2 & Default: Run primary adapter, fall back to local adapter on upstream/config/malformed failure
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
    const failedLabel = adapter.info.id === "gemini" ? "Gemini" : adapter.info.name;
    return AnalyzedBriefSchema.parse({
      ...fallbackBrief,
      warnings: [
        `This response was generated by the local server, not by ${failedLabel} (${adapter.info.name} returned: ${reason}). Switched to ${fallback.info.name} to extract findings and major blocking questions from your text.`,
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
    strategy?: AnalysisStrategy;
    fallbackAdapter?: LlmAdapter;
    geminiAdapter?: LlmAdapter;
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
  let transcriptionNotice: string | null = null;
  let transcriptionUsedGemini = false;

  try {
    if (
      options?.strategy === "local-first" &&
      process.env.DISABLE_LOCAL_WHISPER === "true" &&
      !options.fallbackTranscript?.trim() &&
      options.geminiAdapter?.transcribeAudio
    ) {
      rawTranscript = await options.geminiAdapter.transcribeAudio(
        audioBuffer,
        mimeType,
        options
      );
      activeAdapter = options.geminiAdapter;
      transcriptionUsedGemini = true;
      transcriptionNotice = `Local Whisper is disabled on this low-memory server, so audio transcription ran directly with ${options.geminiAdapter.info.name}.`;
    } else {
      rawTranscript = await adapter.transcribeAudio(audioBuffer, mimeType, options);
    }
  } catch (error) {
    if (options?.strategy === "local-first" && options.geminiAdapter?.transcribeAudio) {
      console.warn(
        `[analyze] local_audio_escalate_to_gemini primary=${adapter.info.id} target=${options.geminiAdapter.info.id}`
      );
      rawTranscript = await options.geminiAdapter.transcribeAudio(
        audioBuffer,
        mimeType,
        options
      );
      activeAdapter = options.geminiAdapter;
      transcriptionUsedGemini = true;
      transcriptionNotice = `Local Whisper could not transcribe this recording (${summarizeProviderFailure(error)}), so audio transcription escalated to ${options.geminiAdapter.info.name}.`;
    } else {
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

      try {
        rawTranscript = await fallback.transcribeAudio(audioBuffer, mimeType, options);
      } catch (fallbackError) {
        throw new ProviderUpstreamError(
          `${adapter.info.name} audio failed (${summarizeProviderFailure(error)}) and ${fallback.info.name} backup also failed (${summarizeProviderFailure(fallbackError)}).`,
          502
        );
      }
      activeAdapter = fallback;
      const reason = summarizeProviderFailure(error);
      const failedLabel = adapter.info.id === "gemini" ? "Gemini" : adapter.info.name;
      transcriptionNotice = `This response was generated by the local server, not by ${failedLabel} (${adapter.info.name} audio returned: ${reason}). Used local Whisper transcription and local question generation.`;
    }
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
    strategy: transcriptionUsedGemini ? "gemini-first" : options?.strategy,
    fallbackAdapter:
      transcriptionUsedGemini
        ? adapter
        : activeAdapter === adapter
          ? options?.fallbackAdapter
          : undefined,
    geminiAdapter: options?.geminiAdapter,
  });

  if (transcriptionNotice) {
    brief.warnings.unshift(transcriptionNotice);
    if (!transcriptionUsedGemini && activeAdapter !== adapter) {
      brief.provider = {
        ...activeAdapter.info,
        name: `Local Analyzer (Fallback from ${adapter.info.name})`,
      };
    }
  }

  if (normalized.length > maxChars) {
    brief.warnings.push(
      `Call transcript exceeded ${maxChars.toLocaleString()} characters and was truncated before extraction.`
    );
  }

  return AnalyzedBriefSchema.parse(brief);
}
