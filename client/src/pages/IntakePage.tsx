import { motion } from "framer-motion";
import { ArrowRight, Lock, Mic, MessageSquareText, Server } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  MAX_REQUEST_CHARS_DEFAULT,
  type AnalysisStrategy,
} from "../../../shared/schema.js";
import { AnalysisScanner } from "../components/AnalysisScanner.js";
import { AudioIntakePanel } from "../components/AudioIntakePanel.js";
import { useBriefSession } from "../context/BriefSessionContext.js";

const SAMPLE_REQUESTS = [
  {
    label: "Website + gallery ASAP",
    text: "Build a website with a gallery ASAP.",
  },
  {
    label: "Clinic booking + Stripe",
    text: "Build a clinic appointment booking system with Stripe checkout ASAP. Needs to look modern and be affordable.",
  },
  {
    label: "Real estate + AI chatbot",
    text: "Create a real estate listing portal with map search and an AI chatbot on WordPress or React. Target launch by 2026-12-20.",
  },
  {
    label: "Contradictory thread (risks)",
    text: "[Initial Request]\nWe need a simple website with a gallery and booking form in two months on a tight budget.\n\n[Follow-up #1]\nActually we also need multi-vendor marketplace payouts with Stripe Connect, HIPAA compliance, and two-way ERP sync ready by Friday.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Exact quote verification",
    body: "Every confirmed requirement must match a verbatim span in the client's message or transcript. Unverified extractions are downgraded to Unclear and flagged for review.",
  },
  {
    step: "02",
    title: "Blocker-ranked questions",
    body: "Focuses on the 3 to 4 questions blocking your quote first, lets you check off asked items, and separates later-phase follow-up questions.",
  },
  {
    step: "03",
    title: "Confirmed-only checklist and thread",
    body: "Only Confirmed findings enter the base deliverables checklist. Append client replies in session history while keeping team edits clearly marked.",
  },
];

const STATUS_RULES = [
  {
    label: "Confirmed",
    tone: "text-[#166534] bg-[#F0FDF4] border-[#166534]/20",
    rule: "Explicit in input with an exact verbatim quote; eligible for deliverables checklist.",
  },
  {
    label: "Unclear",
    tone: "text-[#B45309] bg-[#FFFBEB] border-[#B45309]/25",
    rule: "Vague, conflicting, or unverified quote; held back for client clarification.",
  },
  {
    label: "Missing",
    tone: "text-[#B91C1C] bg-[#FEF2F2] border-[#B91C1C]/20",
    rule: "Unsettled decision with no quote; marked To be confirmed before quoting.",
  },
];

function getCloudProviderCopy(providerId: string) {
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

function buildStrategyOptions(cloud: ReturnType<typeof getCloudProviderCopy>): Array<{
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

const easeOutExpo = [0.22, 1, 0.36, 1] as const;

export function IntakePage() {
  const navigate = useNavigate();
  const {
    provider,
    strategy,
    setStrategy,
    backendStatus,
    isLoading,
    errorMessage,
    clearError,
    analyzeText,
    analyzeAudio,
  } = useBriefSession();

  const cloudCopy = getCloudProviderCopy(provider.id);
  const strategyOptions = buildStrategyOptions(cloudCopy);
  const formatSpecs = [
    {
      kind: "Text messages",
      spec: "Emails, Slack/WhatsApp notes, or call transcripts up to 10,000 characters (UTF-8 plain text).",
    },
    {
      kind: "Voice & audio",
      spec: "Live browser mic recording (WebM/Opus) or uploaded MP3, WAV, WebM, M4A, and OGG files up to 10 MB.",
    },
    {
      kind: `Whisper & ${cloudCopy.shortName}`,
      spec: cloudCopy.audioSpec,
    },
    {
      kind: "Brief export",
      spec: "Validated JSON brief, interactive checklist and question tracker, clipboard copy, and downloadable .md Markdown.",
    },
  ];

  const activeStrategyInfo =
    strategyOptions.find((opt) => opt.id === strategy) ?? strategyOptions[0]!;
  const scannerProviderLabel =
    strategy === "local-first"
      ? `Local Server → ${cloudCopy.shortName}`
      : strategy === "local-only"
        ? "Local Server (Offline)"
        : provider.name;

  const [intakeMode, setIntakeMode] = useState<"text" | "audio">("text");
  const [inputText, setInputText] = useState("");

  const charPct = Math.min(
    100,
    Math.round((inputText.length / MAX_REQUEST_CHARS_DEFAULT) * 100)
  );

  const submitText = async () => {
    const projectId = await analyzeText(inputText);
    if (projectId) {
      setInputText("");
      navigate(`/project/${projectId}`);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitText();
  };

  const handleAudioSubmit = async (
    audioFile: File,
    fallbackTranscript?: string
  ) => {
    const projectId = await analyzeAudio(audioFile, fallbackTranscript);
    if (projectId) {
      navigate(`/project/${projectId}`);
    }
  };

  const handleTextareaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !isLoading) {
      e.preventDefault();
      void submitText();
    }
  };

  return (
    <div className="space-y-16 py-4 lg:py-8">
      {/* Split Intake Hero — items-start prevents left column shift across Text/Audio switches */}
      <section
        aria-label="Client request intake"
        className="grid items-start gap-8 lg:grid-cols-12 lg:gap-12"
      >
        {/* Left 6 cols: Editorial copy, plain metrics, and live quote-proof example */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: easeOutExpo }}
          className="space-y-6 lg:col-span-6"
        >
          <div className="space-y-4">
            <h1 className="text-[36px] font-medium leading-[1.06] tracking-[-0.025em] text-[#1F1B16] sm:text-[44px] lg:text-[56px]">
              Turn unclear client requests into{" "}
              <span className="font-hero-serif text-[#1D4ED8]">
                verified briefs
              </span>{" "}
              before you quote
            </h1>
            <p className="max-w-[36rem] text-[18px] leading-[1.55] text-[#5E554A]">
              Paste a client message or record a discovery call. BriefReady locks
              deliverables to verbatim quotes, flags ambiguity, and ranks the
              questions blocking your estimate.
            </p>
          </div>

          {/* Stat Strip */}
          <div className="grid grid-cols-3 divide-x divide-[#1F1B16]/[0.09] border-y border-[#1F1B16]/[0.09] py-4">
            <div className="pr-4">
              <p className="font-mono text-[24px] font-medium leading-none text-[#1F1B16]">
                100%
              </p>
              <p className="mt-1.5 text-[13px] text-[#5E554A]">Quote-verified</p>
            </div>
            <div className="px-4">
              <p className="font-mono text-[24px] font-medium leading-none text-[#1F1B16]">
                Text &amp; call
              </p>
              <p className="mt-1.5 text-[13px] text-[#5E554A]">
                Verbatim transcription
              </p>
            </div>
            <div className="pl-4">
              <p className="font-mono text-[24px] font-medium leading-none text-[#1F1B16]">
                No server DB
              </p>
              <p className="mt-1.5 text-[13px] text-[#5E554A]">
                Signed-in &amp; demo briefs save in browser
              </p>
            </div>
          </div>

          {/* Live Evidence Proof Card */}
          <div className="paper-card overflow-hidden rounded-[12px]">
            <div className="flex items-center justify-between border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/60 px-4 py-3">
              <span className="font-mono text-[12px] text-[#5E554A]">
                Example proof
              </span>
              <button
                type="button"
                onClick={() => {
                  setIntakeMode("text");
                  setInputText("Build a website with a gallery ASAP.");
                  clearError();
                }}
                className="inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[13px] font-medium text-[#1D4ED8] transition-colors duration-150 hover:bg-[#EFE9DF]"
              >
                <span>Load example</span>
                <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <p className="rounded-[8px] bg-[#EFE9DF]/60 px-3.5 py-2.5 font-mono text-[13px] text-[#1F1B16]">
                &ldquo;Build a{" "}
                <mark className="rounded-[4px] bg-[#DCFCE7] px-1 text-[#166534]">
                  website
                </mark>{" "}
                with a{" "}
                <mark className="rounded-[4px] bg-[#DCFCE7] px-1 text-[#166534]">
                  gallery
                </mark>{" "}
                <mark className="rounded-[4px] bg-[#FEF3C7] px-1 text-[#B45309]">
                  ASAP
                </mark>
                .&rdquo;
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-[8px] border border-[#166534]/20 bg-[#F0FDF4] p-2.5">
                  <p className="font-mono text-[12px] font-medium text-[#166534]">
                    Confirmed
                  </p>
                  <p className="mt-1 text-[13px] text-[#1F1B16]">
                    Website and gallery
                  </p>
                </div>
                <div className="rounded-[8px] border border-[#B45309]/20 bg-[#FFFBEB] p-2.5">
                  <p className="font-mono text-[12px] font-medium text-[#B45309]">
                    Unclear
                  </p>
                  <p className="mt-1 text-[13px] text-[#1F1B16]">
                    ASAP timeline
                  </p>
                </div>
                <div className="rounded-[8px] border border-[#B91C1C]/20 bg-[#FEF2F2] p-2.5">
                  <p className="font-mono text-[12px] font-medium text-[#B91C1C]">
                    Missing
                  </p>
                  <p className="mt-1 text-[13px] text-[#1F1B16]">
                    Pages and content owner
                  </p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Right 6 cols: Locked-Frame Interactive Intake Panel */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.06, ease: easeOutExpo }}
          className="space-y-4 lg:col-span-6"
        >
          {backendStatus === "waking" && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-[12px] border border-[#B45309]/25 bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#B45309]"
            >
              Backend server is on cold sleep and starting soon — waking it up in
              the background (first wake-up takes 20 to 45 seconds).
            </div>
          )}
          <section
            aria-labelledby="paste-request-heading"
            className="paper-panel overflow-hidden rounded-[16px]"
          >
            {/* Fixed Console Mode Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/70 px-5 py-3.5">
              <h2
                id="paste-request-heading"
                className="text-[15px] font-medium text-[#1F1B16]"
              >
                {intakeMode === "text"
                  ? "Paste client request"
                  : "Record or upload call"}
              </h2>

              <div className="flex items-center gap-1 rounded-[8px] border border-[#1F1B16]/10 bg-[#FDFBF7] p-1">
                <button
                  type="button"
                  aria-pressed={intakeMode === "text"}
                  onClick={() => {
                    setIntakeMode("text");
                    clearError();
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium transition-colors duration-150 ${
                    intakeMode === "text"
                      ? "bg-[#1F1B16] text-[#FDFBF7]"
                      : "text-[#5E554A] hover:text-[#1F1B16]"
                  }`}
                >
                  <MessageSquareText
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>Text</span>
                </button>
                <button
                  type="button"
                  aria-pressed={intakeMode === "audio"}
                  onClick={() => {
                    setIntakeMode("audio");
                    clearError();
                  }}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium transition-colors duration-150 ${
                    intakeMode === "audio"
                      ? "bg-[#1F1B16] text-[#FDFBF7]"
                      : "text-[#5E554A] hover:text-[#1F1B16]"
                  }`}
                >
                  <Mic size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>Call audio</span>
                </button>
              </div>
            </div>

            {/* Analysis Engine Strategy Bar (same across Text and Audio modes) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F1B16]/[0.08] bg-[#FDFBF7] px-5 py-2.5">
              <span className="text-[12px] text-[#7B7266]">Engine</span>
              <div
                role="group"
                aria-label="Analysis engine strategy"
                className="flex flex-wrap items-center gap-1"
              >
                {strategyOptions.map((opt) => {
                  const selected = strategy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isLoading}
                      aria-pressed={selected}
                      onClick={() => setStrategy(opt.id)}
                      className={`h-8 rounded-[6px] px-2.5 text-[12px] font-medium transition-colors duration-150 ${
                        selected
                          ? "bg-[#1D4ED8] text-[#FDFBF7]"
                          : "border border-[#1F1B16]/12 bg-[#F7F4EE] text-[#5E554A] hover:bg-[#EFE9DF] hover:text-[#1F1B16]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Locked minimum height prevents UI frame jumping between Text & Call modes */}
            <div className="flex min-h-[428px] flex-col">
              {intakeMode === "audio" ? (
                <AudioIntakePanel
                  isLoading={isLoading}
                  disableLiveCaptions={strategy === "local-only"}
                  onAnalyzeAudio={handleAudioSubmit}
                  scanner={
                    isLoading ? (
                      <AnalysisScanner
                        mode="audio"
                        providerName={scannerProviderLabel}
                      />
                    ) : null
                  }
                  errorBanner={
                    errorMessage ? (
                      <div
                        role="alert"
                        className="rounded-[12px] border border-[#B91C1C]/20 bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#B91C1C]"
                      >
                        {errorMessage}
                      </div>
                    ) : null
                  }
                />
              ) : (
                <div className="flex flex-1 flex-col">
                  <div className="flex min-h-[52px] flex-wrap items-center gap-2 border-b border-[#1F1B16]/[0.08] px-5 py-2.5">
                    <span className="text-[12px] text-[#7B7266]">Samples</span>
                    {SAMPLE_REQUESTS.map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        onClick={() => {
                          setInputText(sample.text);
                          clearError();
                        }}
                        className="btn-secondary h-8 rounded-[6px] px-2.5 text-[12px] font-medium"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={handleTextSubmit}
                    className="flex flex-1 flex-col justify-between p-5"
                  >
                    <div className="space-y-3">
                      <label htmlFor="client-request-textarea" className="sr-only">
                        Client message or brief snippet
                      </label>
                      <textarea
                        id="client-request-textarea"
                        rows={8}
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        onKeyDown={handleTextareaKeyDown}
                        placeholder='Paste an email, message, or call note, such as "Build a website with a gallery ASAP."'
                        className="w-full resize-y rounded-[8px] border border-[#1F1B16]/12 bg-[#F7F4EE] p-4 font-mono text-[14px] leading-relaxed text-[#1F1B16] transition-colors duration-150 placeholder:text-[#7B7266] focus:border-[#1D4ED8] focus:bg-[#FDFBF7] focus:outline-none"
                      />

                      <div>
                        <div className="mb-1.5 flex items-center justify-between font-mono text-[12px]">
                          <span
                            className={
                              inputText.length > MAX_REQUEST_CHARS_DEFAULT
                                ? "font-medium text-[#B91C1C]"
                                : "text-[#5E554A]"
                            }
                          >
                            {inputText.length.toLocaleString()} /{" "}
                            {MAX_REQUEST_CHARS_DEFAULT.toLocaleString()} chars
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[#7B7266]">
                            <kbd className="keycap">Ctrl</kbd>
                            <span>+</span>
                            <kbd className="keycap">Enter</kbd>
                            <span>to analyze</span>
                          </span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-[4px] bg-[#EFE9DF]">
                          <div
                            style={{ width: `${charPct}%` }}
                            className={`h-full transition-[width] duration-200 ${
                              inputText.length > MAX_REQUEST_CHARS_DEFAULT
                                ? "bg-[#B91C1C]"
                                : "bg-[#1D4ED8]"
                            }`}
                          />
                        </div>
                      </div>

                      {isLoading && (
                        <AnalysisScanner
                          mode="text"
                          providerName={scannerProviderLabel}
                        />
                      )}

                      {errorMessage && (
                        <div
                          role="alert"
                          className="rounded-[12px] border border-[#B91C1C]/20 bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#B91C1C]"
                        >
                          {errorMessage}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-[12px] text-[#7B7266]">
                        Draft output requires manual review
                      </p>
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="btn-primary inline-flex h-11 items-center gap-2 rounded-[8px] px-5 text-[14px] font-medium disabled:opacity-50"
                      >
                        <span>{isLoading ? "Analyzing" : "Analyze request"}</span>
                        {!isLoading && (
                          <ArrowRight
                            size={16}
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </section>

          {/* Privacy & Provider Notices */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div role="note" className="paper-card rounded-[12px] p-4 text-[13px]">
              <div className="flex items-center gap-2 font-medium text-[#1F1B16]">
                <Lock
                  size={16}
                  strokeWidth={1.5}
                  className="text-[#5E554A]"
                  aria-hidden="true"
                />
                <span>Remove passwords and secrets</span>
              </div>
              <p className="mt-1 leading-relaxed text-[#5E554A]">
                Strip tokens and private details before submitting. Guest briefs
                stay in memory; signed-in and demo projects are saved in this
                browser. {cloudCopy.privacySentence}, and live
                mic captions (disabled in Local only mode) use your browser
                vendor&apos;s speech service.
              </p>
            </div>
            <div role="note" className="paper-card rounded-[12px] p-4 text-[13px]">
              <div className="flex items-center gap-2 font-medium text-[#1F1B16]">
                <Server
                  size={16}
                  strokeWidth={1.5}
                  className="text-[#5E554A]"
                  aria-hidden="true"
                />
                <span>Engine: {activeStrategyInfo.label}</span>
              </div>
              <p className="mt-1 leading-relaxed text-[#5E554A]">
                {activeStrategyInfo.description}
              </p>
            </div>
          </div>
        </motion.div>
      </section>

      {/* Home Page Details: Specification Process & Evidence Rules */}
      <section
        aria-labelledby="brief-process-heading"
        className="space-y-8 border-t border-[#1F1B16]/[0.09] pt-12"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-[12px] text-[#7B7266]">
              How BriefReady works
            </p>
            <h2
              id="brief-process-heading"
              className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#1F1B16] sm:text-[32px]"
            >
              Separates client facts from assumptions before estimation
            </h2>
          </div>
          <p className="max-w-md text-[14px] leading-relaxed text-[#5E554A]">
            Client messages are isolated as untrusted data. Only statements backed
            by an exact quote become confirmed scope.
          </p>
        </div>

        {/* 3-Step Architectural Ledger */}
        <div className="grid divide-y divide-[#1F1B16]/[0.09] rounded-[12px] border border-[#1F1B16]/[0.09] bg-[#FDFBF7] md:grid-cols-3 md:divide-x md:divide-y-0">
          {WORKFLOW_STEPS.map((item) => (
            <div key={item.step} className="space-y-2 p-6">
              <p className="font-mono text-[12px] text-[#7B7266]">{item.step}</p>
              <h3 className="text-[16px] font-medium text-[#1F1B16]">
                {item.title}
              </h3>
              <p className="text-[14px] leading-relaxed text-[#5E554A]">
                {item.body}
              </p>
            </div>
          ))}
        </div>

        {/* Evidence Classification Reference */}
        <div className="paper-card overflow-hidden rounded-[12px]">
          <div className="border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/50 px-5 py-3">
            <h3 className="text-[14px] font-medium text-[#1F1B16]">
              Evidence classification rules
            </h3>
          </div>
          <div className="divide-y divide-[#1F1B16]/[0.08]">
            {STATUS_RULES.map((item) => (
              <div
                key={item.label}
                className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-6"
              >
                <span
                  className={`inline-flex w-28 shrink-0 items-center justify-center rounded-[6px] border px-2.5 py-0.5 font-mono text-[12px] font-medium ${item.tone}`}
                >
                  {item.label}
                </span>
                <p className="text-[14px] text-[#5E554A]">{item.rule}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Engine Modes & Supported Formats */}
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="paper-card overflow-hidden rounded-[12px]">
            <div className="border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/50 px-5 py-3">
              <h3 className="text-[14px] font-medium text-[#1F1B16]">
                Analysis engines (Local and {cloudCopy.shortName})
              </h3>
            </div>
            <div className="divide-y divide-[#1F1B16]/[0.08]">
              {strategyOptions.map((opt) => (
                <div key={opt.id} className="space-y-1 px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[13px] font-medium text-[#1F1B16]">
                      {opt.label}
                    </span>
                    {opt.id === "local-first" && (
                      <span className="rounded-[6px] border border-[#1D4ED8]/20 bg-[#EFF6FF] px-2 py-0.5 font-mono text-[11px] text-[#1D4ED8]">
                        Default
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#5E554A]">
                    {opt.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="paper-card overflow-hidden rounded-[12px]">
            <div className="border-b border-[#1F1B16]/[0.08] bg-[#EFE9DF]/50 px-5 py-3">
              <h3 className="text-[14px] font-medium text-[#1F1B16]">
                Supported input and export formats
              </h3>
            </div>
            <div className="divide-y divide-[#1F1B16]/[0.08]">
              {formatSpecs.map((item) => (
                <div
                  key={item.kind}
                  className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-start sm:gap-4"
                >
                  <span className="w-32 shrink-0 font-mono text-[12px] font-medium text-[#1F1B16]">
                    {item.kind}
                  </span>
                  <p className="text-[13px] leading-relaxed text-[#5E554A]">
                    {item.spec}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
