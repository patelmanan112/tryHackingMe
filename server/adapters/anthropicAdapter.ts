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
} from "./types.js";

export class AnthropicLlmAdapter implements LlmAdapter {
  readonly info = getProviderPublicInfo("anthropic");
  private readonly apiKey: string;
  private readonly model: string;

  constructor(
    apiKey = process.env.ANTHROPIC_API_KEY ?? "",
    model = process.env.ANTHROPIC_MODEL ?? "claude-3-5-haiku-latest"
  ) {
    this.apiKey = apiKey.trim();
    this.model = model.trim() || "claude-3-5-haiku-latest";
  }

  async extractFindings(
    requestText: string,
    options?: ExtractOptions
  ): Promise<string> {
    if (!this.apiKey) {
      throw new ProviderConfigurationError(
        "ANTHROPIC_API_KEY is not configured on the server."
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 2048,
          temperature: 0.1,
          system: EXTRACTION_SYSTEM_PROMPT,
          messages: [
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
          `Anthropic provider returned HTTP ${response.status}.`,
          502
        );
      }

      const data = (await response.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const textBlock = data.content?.find((b) => b.type === "text")?.text;
      if (!textBlock) {
        throw new ProviderUpstreamError(
          "Anthropic provider returned an empty response.",
          502
        );
      }
      return textBlock;
    } catch (error) {
      if (error instanceof ProviderConfigurationError || error instanceof ProviderUpstreamError) {
        throw error;
      }
      throw new ProviderUpstreamError("Failed to reach Anthropic provider.", 502);
    } finally {
      clearTimeout(timer);
    }
  }
}
