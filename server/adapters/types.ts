import type { ProviderPublicInfo } from "../../shared/providerInfo.js";

export interface ExtractOptions {
  retryError?: string;
}

export interface TranscribeOptions {
  fileName?: string;
  fallbackTranscript?: string;
}

export interface LlmAdapter {
  readonly info: ProviderPublicInfo;
  extractFindings(requestText: string, options?: ExtractOptions): Promise<string>;
  transcribeAudio?(
    audioBuffer: Buffer,
    mimeType: string,
    options?: TranscribeOptions
  ): Promise<string>;
}

export class ProviderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderConfigurationError";
  }
}

export class ProviderUpstreamError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 502) {
    super(message);
    this.name = "ProviderUpstreamError";
    this.statusCode = statusCode;
  }
}
