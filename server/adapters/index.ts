import { normalizeProviderId } from "../../shared/providerInfo.js";
import { AnthropicLlmAdapter } from "./anthropicAdapter.js";
import { GeminiLlmAdapter } from "./geminiAdapter.js";
import { MockLlmAdapter } from "./mockAdapter.js";
import { OpenAiLlmAdapter } from "./openaiAdapter.js";
import type { LlmAdapter } from "./types.js";

export function createLlmAdapter(providerRaw = process.env.LLM_PROVIDER): LlmAdapter {
  const providerId = normalizeProviderId(providerRaw);

  switch (providerId) {
    case "openai":
      return new OpenAiLlmAdapter();
    case "gemini":
      return new GeminiLlmAdapter();
    case "anthropic":
      return new AnthropicLlmAdapter();
    case "mock":
    default:
      return new MockLlmAdapter();
  }
}

export * from "./types.js";
export { MockLlmAdapter } from "./mockAdapter.js";
export { OpenAiLlmAdapter } from "./openaiAdapter.js";
export { GeminiLlmAdapter } from "./geminiAdapter.js";
export { AnthropicLlmAdapter } from "./anthropicAdapter.js";
