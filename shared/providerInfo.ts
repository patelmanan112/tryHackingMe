export type ProviderId = "mock" | "openai" | "gemini" | "anthropic";

export interface ProviderPublicInfo {
  id: ProviderId;
  name: string;
  isExternal: boolean;
  retentionNotice: string;
}

const PROVIDER_CATALOG: Record<ProviderId, ProviderPublicInfo> = {
  mock: {
    id: "mock",
    name: "Local Analyzer + Whisper (Offline)",
    isExternal: false,
    retentionNotice:
      "Runs locally on this server with local Whisper speech-to-text and deterministic extraction. No data is sent to any external AI provider.",
  },
  openai: {
    id: "openai",
    name: "OpenAI API",
    isExternal: true,
    retentionNotice:
      "Text is sent to OpenAI's API for structured extraction under OpenAI API data-usage terms. Remove secrets before submitting.",
  },
  gemini: {
    id: "gemini",
    name: "Google Gemini API",
    isExternal: true,
    retentionNotice:
      "Text is sent to Google's Gemini API for structured extraction under Gemini API terms. Remove secrets before submitting.",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic Claude API",
    isExternal: true,
    retentionNotice:
      "Text is sent to Anthropic's Messages API for structured extraction under Anthropic API terms. Remove secrets before submitting.",
  },
};

export function normalizeProviderId(raw?: string): ProviderId {
  const normalized = (raw ?? "mock").trim().toLowerCase();
  if (
    normalized === "mock" ||
    normalized === "openai" ||
    normalized === "gemini" ||
    normalized === "anthropic"
  ) {
    return normalized;
  }
  return "mock";
}

export function getProviderPublicInfo(rawProvider?: string): ProviderPublicInfo {
  return PROVIDER_CATALOG[normalizeProviderId(rawProvider)];
}
