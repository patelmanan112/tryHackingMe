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

function normalizeAudioMimeType(rawMime: string): string {
  const base = rawMime.split(";")[0]?.trim().toLowerCase() ?? "audio/webm";
  if (base === "video/webm") return "audio/webm";
  if (base === "audio/x-wav") return "audio/wav";
  if (base === "audio/mp3") return "audio/mpeg";
  if (base === "audio/x-m4a") return "audio/mp4";
  return base;
}

export class GeminiLlmAdapter implements LlmAdapter {
  readonly info = getProviderPublicInfo("gemini");
  private readonly apiKey: string;
  private readonly model: string;

  constructor(
    apiKey = process.env.GEMINI_API_KEY ?? "",
    model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite"
  ) {
    this.apiKey = apiKey.trim();
    this.model = model.trim() || "gemini-3.5-flash-lite";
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

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent`;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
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
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = "";
        try {
          const errJson = (await response.json()) as {
            error?: { message?: string };
          };
          if (errJson.error?.message) {
            detail = ` (${errJson.error.message.slice(0, 160)})`;
          }
        } catch {
          // Ignore unparseable error body
        }
        throw new ProviderUpstreamError(
          `Gemini audio transcription returned HTTP ${response.status}${detail}`,
          502
        );
      }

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
    } finally {
      clearTimeout(timer);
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

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent`;

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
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
            temperature: 0.25,
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = "";
        try {
          const errJson = (await response.json()) as {
            error?: { message?: string };
          };
          if (errJson.error?.message) {
            detail = ` (${errJson.error.message.slice(0, 160)})`;
          }
        } catch {
          // Ignore unparseable error body
        }
        throw new ProviderUpstreamError(
          `Gemini provider returned HTTP ${response.status}${detail}`,
          502
        );
      }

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
    } finally {
      clearTimeout(timer);
    }
  }
}
