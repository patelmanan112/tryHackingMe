import type { AnalysisStrategy } from "../../../shared/schema.js";

export interface CloudProviderCopy {
  shortName: string;
  fullName: string;
  vendor: string;
  audioSpec: string;
  privacySentence: string;
}

export function getCloudProviderCopy(providerId: string): CloudProviderCopy {
  if (providerId === "openai") {
    return {
      shortName: "OpenAI",
      fullName: "OpenAI API",
      vendor: "OpenAI",
      audioSpec:
        "Local audio is normalized via ffmpeg to 16 kHz mono PCM for Xenova/whisper-tiny.en, or transcribed via OpenAI.",
      privacySentence:
        "Cloud engines (OpenAI API) send request text or audio to OpenAI",
    };
  }
  if (providerId === "anthropic") {
    return {
      shortName: "Claude",
      fullName: "Anthropic Claude API",
      vendor: "Anthropic",
      audioSpec:
        "Local audio is normalized via ffmpeg to 16 kHz mono PCM for Xenova/whisper-tiny.en; Anthropic Claude API handles text extraction.",
      privacySentence:
        "Cloud engines (Anthropic Claude API) send request text to Anthropic",
    };
  }
  return {
    shortName: "Gemini",
    fullName: "Google Gemini API",
    vendor: "Google",
    audioSpec:
      "Local audio is normalized via ffmpeg to 16 kHz mono PCM for Xenova/whisper-tiny.en, or transcribed directly by Gemini.",
    privacySentence:
      "Gemini engines send request text or audio to Google",
  };
}

export function buildStrategyOptions(cloud: CloudProviderCopy): Array<{
  id: AnalysisStrategy;
  label: string;
  description: string;
}> {
  return [
    {
      id: "local-first",
      label: `Local → ${cloud.shortName}`,
      description: `Tries Local Server (+ Whisper) first; if local cannot confirm scope or fails, sends request text or audio to ${cloud.fullName}.`,
    },
    {
      id: "gemini-first",
      label: `${cloud.shortName} → Local`,
      description: `Sends request text or audio to ${cloud.fullName} first; falls back to Local Server (+ Whisper) if ${cloud.shortName} returns 503 or an error.`,
    },
    {
      id: "local-only",
      label: "Local only",
      description:
        "Runs 100% locally on the server with Whisper STT and heuristic rules. Live mic captions are disabled so no audio goes to browser speech vendors.",
    },
  ];
}
