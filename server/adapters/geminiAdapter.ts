import { getProviderPublicInfo } from "../../shared/providerInfo.js";
import {
  AUDIO_TRANSCRIPTION_PROMPT,
  EXTRACTION_SYSTEM_PROMPT,
  buildExtractionUserPrompt,
} from "../prompts/extractionPrompt.js";
import {
  type ExtractOptions,
  type LlmAdapter,
  ProviderConfigurationError,
  ProviderUpstreamError,
  type TranscribeOptions,
} from "./types.js";

const BACKUP_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-flash-latest",
  "gemini-3-flash-preview",
] as const;

const RETRYABLE_HTTP_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

function normalizeAudioMimeType(rawMime: string): string {
  const base = rawMime.split(";")[0]?.trim().toLowerCase() ?? "audio/webm";
  if (base === "video/webm") return "audio/webm";
  if (base === "audio/x-wav") return "audio/wav";
  if (base === "audio/mp3") return "audio/mpeg";
  if (base === "audio/x-m4a") return "audio/mpeg";
  return base;
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GeminiAdapterOptions {
  retryDelayMs?: number;
}

export class GeminiLlmAdapter implements LlmAdapter {
  readonly info = getProviderPublicInfo("gemini");
  private readonly apiKey: string;
  private readonly model: string;
  private readonly retryDelayMs: number;

  constructor(
    apiKey = process.env.GEMINI_API_KEY ?? "",
    model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite",
    options: GeminiAdapterOptions = {}
  ) {
    this.apiKey = apiKey.trim();
    this.model = model.trim() || "gemini-3.5-flash-lite";
    this.retryDelayMs = options.retryDelayMs ?? 350;
  }

  private getCandidateModels(): string[] {
    return Array.from(new Set([this.model, ...BACKUP_GEMINI_MODELS]));
  }

  private async requestWithRetryAndFallback(params: {
    payload: Record<string, unknown>;
    timeoutMs: number;
    failurePrefix: string;
  }): Promise<Response> {
    const models = this.getCandidateModels();
    let lastStatus = 502;
    let lastDetail = "";

    for (let idx = 0; idx < models.length; idx++) {
      const candidateModel = models[idx]!;
      const maxModelAttempts = idx === 0 ? 2 : 1;

      for (let attempt = 1; attempt <= maxModelAttempts; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), params.timeoutMs);
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          candidateModel
        )}:generateContent`;

        try {
          const response = await fetch(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": this.apiKey,
            },
            body: JSON.stringify(params.payload),
            signal: controller.signal,
          });

          if (response.ok) {
            return response;
          }

          lastStatus = response.status;
          lastDetail = "";
          try {
            const errJson = (await response.json()) as {
              error?: { message?: string };
            };
            if (errJson.error?.message) {
              lastDetail = ` (${errJson.error.message.slice(0, 160)})`;
            }
          } catch {
            // Ignore unparseable error body
          }

          if (!RETRYABLE_HTTP_STATUSES.has(response.status)) {
            throw new ProviderUpstreamError(
              `${params.failurePrefix} returned HTTP ${response.status}${lastDetail}`,
              502
            );
          }

          // Don't waste an extra retry on 404 (switch straight to next backup model)
          if (response.status === 404) {
            break;
          }

          if (attempt < maxModelAttempts) {
            await delay(this.retryDelayMs);
          }
        } catch (error) {
          if (error instanceof ProviderUpstreamError) {
            throw error;
          }
          lastDetail = "";
          if (attempt < maxModelAttempts) {
            await delay(this.retryDelayMs);
          }
        } finally {
          clearTimeout(timer);
        }
      }
    }

    throw new ProviderUpstreamError(
      `${params.failurePrefix} returned HTTP ${lastStatus}${lastDetail}`,
      502
    );
  }

  async transcribeAudio(
    audioBuffer: Buffer,
    mimeType: string,
    _options?: TranscribeOptions
  ): Promise<string> {
    if (!this.apiKey) {
      throw new ProviderConfigurationError(
        "GEMINI_API_KEY is not configured on the server."
      );
    }

    try {
      const response = await this.requestWithRetryAndFallback({
        timeoutMs: 65000,
        failurePrefix: "Gemini audio transcription",
        payload: {
          systemInstruction: {
            parts: [{ text: AUDIO_TRANSCRIPTION_PROMPT }],
          },
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: normalizeAudioMimeType(mimeType),
                    data: audioBuffer.toString("base64"),
                  },
                },
                {
                  text: "Transcribe this client call or voice note verbatim.",
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 4096,
          },
        },
      });

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string; thought?: boolean }>;
          };
        }>;
      };

      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const transcript = parts
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text)
        .join("")
        .trim();

      if (!transcript || transcript === "[NO_SPEECH_DETECTED]") {
        throw new ProviderUpstreamError(
          "No intelligible speech could be transcribed from the audio.",
          422
        );
      }

      return transcript;
    } catch (error) {
      if (
        error instanceof ProviderConfigurationError ||
        error instanceof ProviderUpstreamError
      ) {
        throw error;
      }
      throw new ProviderUpstreamError(
        "Failed to reach Gemini provider for audio transcription.",
        502
      );
    }
  }

  async extractFindings(
    requestText: string,
    options?: ExtractOptions
  ): Promise<string> {
    if (!this.apiKey) {
      throw new ProviderConfigurationError(
        "GEMINI_API_KEY is not configured on the server."
      );
    }

    try {
      const response = await this.requestWithRetryAndFallback({
        timeoutMs: 35000,
        failurePrefix: "Gemini provider",
        payload: {
          systemInstruction: {
            parts: [{ text: EXTRACTION_SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: buildExtractionUserPrompt(requestText, options?.retryError),
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
          },
        },
      });

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string; thought?: boolean }>;
          };
        }>;
      };

      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const content = parts
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text)
        .join("")
        .trim();

      if (!content) {
        throw new ProviderUpstreamError(
          "Gemini provider returned an empty response.",
          502
        );
      }
      return content;
    } catch (error) {
      if (
        error instanceof ProviderConfigurationError ||
        error instanceof ProviderUpstreamError
      ) {
        throw error;
      }
      throw new ProviderUpstreamError("Failed to reach Gemini provider.", 502);
    }
  }
}
