import { getProviderPublicInfo } from "../../shared/providerInfo.js";
import {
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

export class OpenAiLlmAdapter implements LlmAdapter {
  readonly info = getProviderPublicInfo("openai");
  private readonly apiKey: string;
  private readonly model: string;

  constructor(
    apiKey = process.env.OPENAI_API_KEY ?? "",
    model = process.env.OPENAI_MODEL ?? "gpt-4o-mini"
  ) {
    this.apiKey = apiKey.trim();
    this.model = model.trim() || "gpt-4o-mini";
  }

  async transcribeAudio(
    audioBuffer: Buffer,
    mimeType: string,
    options?: TranscribeOptions
  ): Promise<string> {
    if (!this.apiKey) {
      throw new ProviderConfigurationError(
        "OPENAI_API_KEY is not configured on the server."
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    const form = new FormData();
    const cleanMime = mimeType.split(";")[0]?.trim() || "audio/webm";
    const ext = cleanMime.split("/")[1] || "webm";
    const fileName = options?.fileName || `call.${ext}`;
    const bytes = Uint8Array.from(audioBuffer);
    form.append("file", new Blob([bytes], { type: cleanMime }), fileName);
    form.append("model", "whisper-1");

    try {
      const response = await fetch(
        "https://api.openai.com/v1/audio/transcriptions",
        {
          method: "POST",
          headers: { Authorization: `Bearer ${this.apiKey}` },
          body: form,
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new ProviderUpstreamError(
          `OpenAI transcription returned HTTP ${response.status}.`,
          502
        );
      }

      const data = (await response.json()) as { text?: string };
      const transcript = data.text?.trim();
      if (!transcript) {
        throw new ProviderUpstreamError(
          "OpenAI transcription returned empty text.",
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
        "Failed to reach OpenAI audio transcription.",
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
        "OPENAI_API_KEY is not configured on the server."
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
            {
              role: "user",
              content: buildExtractionUserPrompt(requestText, options?.retryError),
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new ProviderUpstreamError(
          `OpenAI provider returned HTTP ${response.status}.`,
          502
        );
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) {
        throw new ProviderUpstreamError(
          "OpenAI provider returned an empty response.",
          502
        );
      }
      return content;
    } catch (error) {
      if (error instanceof ProviderConfigurationError || error instanceof ProviderUpstreamError) {
        throw error;
      }
      throw new ProviderUpstreamError("Failed to reach OpenAI provider.", 502);
    } finally {
      clearTimeout(timer);
    }
  }
}
