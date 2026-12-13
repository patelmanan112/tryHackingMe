import { useEffect, useState } from "react";

interface AnalysisScannerProps {
  mode: "text" | "audio";
  providerName: string;
}

const TEXT_SEC_MESSAGES = [
  "Isolating client message as untrusted data",
  "Scanning explicit deliverables and scope items",
  "Identifying vague words and open alternatives",
  "Extracting timeline, pages, and budget signals",
  "Verifying extracted quotes against exact input",
  "Checking unverified claims for manual review",
  "Filtering checklist strictly to confirmed items",
  "Scoring blocker severity across scope gaps",
  "Drafting domain-specific clarifying questions",
  "Assembling project brief and markdown export",
];

const AUDIO_SEC_MESSAGES = [
  "Uploading call recording securely in memory",
  "Normalizing audio track to 16 kHz mono PCM",
  "Running speech-to-text transcription on audio",
  "Transcribing spoken requirements and timelines",
  "Refining punctuation and verbatim call phrasing",
  "Isolating call transcript as untrusted data",
  "Extracting confirmed deliverables from transcript",
  "Detecting vague timelines and unstated constraints",
  "Verifying spoken quotes verbatim against transcript",
  "Filtering checklist to client-confirmed scope only",
  "Ranking major blocking questions for the client",
  "Preparing next-call questions and manual checks",
  "Finalizing draft brief and evidence trace links",
];

export function AnalysisScanner({ mode, providerName }: AnalysisScannerProps) {
  const messages = mode === "audio" ? AUDIO_SEC_MESSAGES : TEXT_SEC_MESSAGES;
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    setElapsedMs(0);
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 150);
    return () => window.clearInterval(timer);
  }, [mode, providerName]);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const messageIndex = elapsedSeconds % messages.length;
  const isSlowColdStart = elapsedSeconds >= 5;

  // Smooth continuous asymptotic progress (caps at 97% until server finishes)
  const timeConstantSec = mode === "audio" ? 4.2 : 2.0;
  const elapsedFloatSec = elapsedMs / 1000;
  const rawFraction = 1 - Math.exp(-elapsedFloatSec / timeConstantSec);
  const percent = Math.min(97, Math.max(4, Math.round(rawFraction * 98)));

  const mins = Math.floor(elapsedSeconds / 60);
  const secs = elapsedSeconds % 60;
  const elapsedFormatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="paper-raised mt-4 rounded-[12px] p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[12px] text-[#5E554A]">
          Analyzing via {providerName} · {elapsedFormatted}
        </p>
        <span className="font-mono text-[14px] font-medium text-[#1D4ED8]">
          {percent}%
        </span>
      </div>

      <p className="mt-1.5 text-[14px] font-medium text-[#1F1B16]">
        {messages[messageIndex]}
      </p>

      <div
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Analysis progress"
        className="mt-3 h-2 w-full overflow-hidden rounded-[4px] bg-[#1F1B16]/10"
      >
        <div
          style={{ width: `${percent}%` }}
          className="h-full bg-[#1D4ED8] transition-[width] duration-150 ease-out"
        />
      </div>

      {isSlowColdStart && (
        <p className="mt-3 rounded-[8px] border border-[#B45309]/25 bg-[#FFFBEB] px-3 py-2 text-[12px] text-[#B45309]">
          Backend server may be on cold sleep and starting soon — first wake-up
          can take 20 to 50 seconds. Please keep this tab open.
        </p>
      )}
    </div>
  );
}
