import { ArrowRight, Mic, Square, Upload, Volume2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MAX_AUDIO_BYTES_DEFAULT } from "../../../shared/schema.js";

interface AudioIntakePanelProps {
  isLoading: boolean;
  disableLiveCaptions?: boolean;
  onAnalyzeAudio: (
    audioFile: File,
    fallbackTranscript?: string
  ) => Promise<void>;
  scanner?: React.ReactNode;
  errorBanner?: React.ReactNode;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const DEMO_CALL_URL = "/demo/motorcycle-shop-call.wav";
const DEMO_CALL_FILENAME = "motorcycle-shop-call.wav";
const DEMO_CALL_FALLBACK_TRANSCRIPT =
  "Hi, I'm looking to get a website built for my motorcycle business, and I need it ready within the next two months. Our biggest selling point is that we're a 24/7 shop. Whether a rider needs emergency roadside help, late night repairs, routine servicing, or spare parts, we're always open. I want the site to highlight that round-the-clock availability right on the homepage. Ideally, it should showcase our services and bikes, include an easy booking form, and have a quick call button for emergencies.";

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function AudioIntakePanel({
  isLoading,
  disableLiveCaptions = false,
  onAnalyzeAudio,
  scanner,
  errorBanner,
}: AudioIntakePanelProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [liveCaption, setLiveCaption] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        speechRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
    };
  }, [previewUrl]);

  const clearAudio = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setLiveCaption("");
    setAudioError(null);
    setElapsedSeconds(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const assignAudioFile = (file: File) => {
    setAudioError(null);
    if (file.size === 0) {
      setAudioError("The selected audio file is empty.");
      return;
    }
    if (file.size > MAX_AUDIO_BYTES_DEFAULT) {
      const maxMb = Math.round(MAX_AUDIO_BYTES_DEFAULT / (1024 * 1024));
      setAudioError(
        `Audio exceeds the ${maxMb} MB limit. Upload a shorter clip.`
      );
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const loadDemoAudio = async () => {
    if (isRecording || isLoading || isLoadingDemo) return;
    setAudioError(null);
    setLiveCaption("");
    setIsLoadingDemo(true);
    try {
      const res = await fetch(DEMO_CALL_URL);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const demoFile = new File([blob], DEMO_CALL_FILENAME, {
        type: blob.type || "audio/wav",
      });
      assignAudioFile(demoFile);
      setLiveCaption(DEMO_CALL_FALLBACK_TRANSCRIPT);
    } catch {
      setAudioError("Could not load the demo audio clip.");
    } finally {
      setIsLoadingDemo(false);
    }
  };

  const startRecording = async () => {
    setAudioError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setAudioError(
        "Microphone recording is not supported in this browser. Upload an audio file instead."
      );
      return;
    }

    try {
      clearAudio();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const ext = mimeType.includes("ogg")
          ? "ogg"
          : mimeType.includes("mp4")
            ? "m4a"
            : "webm";
        const recordedFile = new File([blob], `client-call.${ext}`, {
          type: mimeType,
        });
        assignAudioFile(recordedFile);
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };

      const speechWindow = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      const SpeechCtor =
        !disableLiveCaptions
          ? (speechWindow.SpeechRecognition ??
            speechWindow.webkitSpeechRecognition)
          : undefined;
      if (SpeechCtor) {
        try {
          const recognition = new SpeechCtor();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = "en-US";
          let finalized = "";
          recognition.onresult = (event) => {
            let interim = "";
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const res = event.results[i];
              if (!res) continue;
              const text = res[0]?.transcript ?? "";
              if (res.isFinal) {
                finalized += `${text} `;
              } else {
                interim += text;
              }
            }
            setLiveCaption((finalized + interim).trim());
          };
          recognition.onerror = () => {};
          recognition.start();
          speechRef.current = recognition;
        } catch {
          // SpeechRecognition is optional
        }
      }

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setElapsedSeconds(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setAudioError(
        "Microphone access was denied or unavailable. Check browser permissions or upload an audio file."
      );
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      speechRef.current?.stop();
    } catch {
      // Ignore
    }
    speechRef.current = null;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLiveCaption("");
      assignAudioFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setAudioError("Record a call, upload an audio file, or load the demo call first.");
      return;
    }
    await onAnalyzeAudio(selectedFile, liveCaption || undefined);
  };

  return (
    <div className="flex flex-1 flex-col">
      {/* Consistent top sub-bar matching the Samples row in Text mode */}
      <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-2 border-b border-[#1F1B16]/[0.08] px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-[#7B7266]">Demo</span>
          <button
            type="button"
            disabled={isRecording || isLoading || isLoadingDemo}
            onClick={() => void loadDemoAudio()}
            className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] font-medium disabled:opacity-50"
          >
            <Volume2
              size={16}
              strokeWidth={1.5}
              className="text-[#5E554A]"
              aria-hidden="true"
            />
            <span>
              {isLoadingDemo ? "Loading demo" : "24/7 Motorcycle shop call"}
            </span>
          </button>
        </div>
        <span className="font-mono text-[12px] text-[#7B7266]">
          MP3, WAV, WebM, M4A, OGG · Max 10 MB
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-1 flex-col justify-between p-5"
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="paper-card rounded-[12px] p-4">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[14px] font-medium text-[#1F1B16]">
                  Record call
                </span>
                {isRecording && (
                  <span className="font-mono text-[12px] font-medium text-[#B91C1C]">
                    Rec {formatDuration(elapsedSeconds)}
                  </span>
                )}
              </div>
              <p className="mb-3 text-[13px] text-[#5E554A]">
                {disableLiveCaptions
                  ? "Capture mic audio offline (live browser captions disabled in Local only mode)"
                  : "Capture live microphone audio (live preview captions use your browser vendor)"}
              </p>

              {!isRecording ? (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void startRecording()}
                  className="btn-secondary inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] px-4 text-[13px] font-medium disabled:opacity-50"
                >
                  <Mic
                    size={16}
                    strokeWidth={1.5}
                    className="text-[#5E554A]"
                    aria-hidden="true"
                  />
                  <span>Start recording</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="btn-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] px-4 text-[13px] font-medium"
                >
                  <Square size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>Stop ({formatDuration(elapsedSeconds)})</span>
                </button>
              )}
            </div>

            <div className="paper-card rounded-[12px] p-4">
              <p className="mb-1 text-[14px] font-medium text-[#1F1B16]">
                Upload audio file
              </p>
              <p className="mb-3 text-[13px] text-[#5E554A]">
                Select a call recording from your device
              </p>
              <label
                htmlFor="audio-file-input"
                className="btn-secondary inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] px-4 text-[13px] font-medium"
              >
                <Upload
                  size={16}
                  strokeWidth={1.5}
                  className="text-[#5E554A]"
                  aria-hidden="true"
                />
                <span>Choose file</span>
              </label>
              <input
                ref={fileInputRef}
                id="audio-file-input"
                type="file"
                accept="audio/*,.mp3,.wav,.webm,.m4a,.ogg"
                onChange={handleFileChange}
                disabled={isRecording || isLoading}
                className="sr-only"
              />
            </div>
          </div>

          {liveCaption && isRecording ? (
            <div className="paper-raised min-h-[84px] rounded-[12px] p-3.5 text-[13px] text-[#5E554A]">
              <p className="font-mono text-[12px] text-[#7B7266]">Live preview</p>
              <p className="mt-1 text-[#1F1B16]">{liveCaption}</p>
            </div>
          ) : selectedFile && previewUrl ? (
            <div className="paper-raised rounded-[12px] p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[13px] font-medium text-[#1F1B16]">
                    {selectedFile.name}
                  </p>
                  <p className="font-mono text-[12px] text-[#7B7266]">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearAudio}
                  disabled={isLoading}
                  className="btn-secondary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-medium"
                >
                  <X
                    size={16}
                    strokeWidth={1.5}
                    className="text-[#5E554A]"
                    aria-hidden="true"
                  />
                  <span>Clear</span>
                </button>
              </div>
              <audio controls src={previewUrl} className="w-full" />
              <details className="mt-3 rounded-[8px] border border-[#1F1B16]/10 bg-[#FDFBF7] px-3 py-2 text-[12px]">
                <summary className="cursor-pointer font-medium text-[#5E554A] select-none">
                  Optional backup transcript / call notes{" "}
                  {liveCaption ? "(attached)" : "(recommended if server Whisper is offline)"}
                </summary>
                <textarea
                  rows={2}
                  value={liveCaption}
                  onChange={(e) => setLiveCaption(e.target.value)}
                  disabled={isLoading}
                  placeholder="Automatically filled from browser speech preview or demo clip; add fallback notes if needed."
                  className="mt-2 w-full rounded-[6px] border border-[#1F1B16]/12 bg-white px-2.5 py-1.5 text-[12px] text-[#1F1B16] focus:border-[#1D4ED8] focus:outline-none"
                />
              </details>
            </div>
          ) : (
            <div className="flex min-h-[84px] items-center justify-between rounded-[8px] border border-dashed border-[#1F1B16]/15 bg-[#F7F4EE]/70 px-4 py-3 text-[13px] text-[#7B7266]">
              <span>
                No recording attached. Record live audio, upload a clip, or load the
                demo call above.
              </span>
            </div>
          )}

          {scanner}

          {audioError && (
            <div
              role="alert"
              className="rounded-[12px] border border-[#B91C1C]/20 bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#B91C1C]"
            >
              {audioError}
            </div>
          )}

          {errorBanner}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[12px] text-[#7B7266]">
            Draft output requires manual review
          </p>
          <button
            type="submit"
            disabled={isLoading || isRecording || !selectedFile}
            className="btn-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] px-5 text-[14px] font-medium disabled:opacity-50 sm:w-auto"
          >
            <span>
              {isLoading ? "Transcribing and analyzing" : "Transcribe and analyze"}
            </span>
            {!isLoading && (
              <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
