import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

const execFileAsync = promisify(execFile);

const DEFAULT_LOCAL_WHISPER_MODEL = "Xenova/whisper-tiny.en";

let transcriberPromise: Promise<AutomaticSpeechRecognitionPipeline> | null = null;

async function resolveFfmpegPath(): Promise<string> {
  const ffmpegMod = await import("ffmpeg-static");
  const ffmpegPathRaw = ffmpegMod.default ?? ffmpegMod;
  const candidate =
    typeof ffmpegPathRaw === "string"
      ? ffmpegPathRaw
      : (ffmpegPathRaw as unknown as { default?: string })?.default;
  if (!candidate || !fs.existsSync(candidate)) {
    throw new Error("Local ffmpeg binary is unavailable.");
  }
  try {
    fs.chmodSync(candidate, 0o755);
  } catch {
    // Ignore chmod failures on read-only or Windows filesystems
  }
  return candidate;
}

function inferExtension(mimeType: string, fileName?: string): string {
  const nameExt = fileName ? path.extname(fileName).toLowerCase() : "";
  if (nameExt && /^\.[a-z0-9]{2,5}$/.test(nameExt)) {
    return nameExt;
  }
  const base = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base.includes("webm")) return ".webm";
  if (base.includes("mpeg") || base.includes("mp3")) return ".mp3";
  if (base.includes("wav")) return ".wav";
  if (base.includes("ogg")) return ".ogg";
  if (base.includes("mp4") || base.includes("m4a")) return ".m4a";
  return ".audio";
}

export async function decodeAudioToFloat32Mono16k(
  audioBuffer: Buffer,
  mimeType: string,
  fileName?: string
): Promise<Float32Array> {
  const ffmpegPath = await resolveFfmpegPath();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-audio-"));
  const inputPath = path.join(tempDir, `input${inferExtension(mimeType, fileName)}`);
  const outputPath = path.join(tempDir, "normalized.wav");

  try {
    await fs.promises.writeFile(inputPath, audioBuffer);
    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-i",
        inputPath,
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ac",
        "1",
        "-ar",
        "16000",
        outputPath,
      ],
      { timeout: 30_000, maxBuffer: 8 * 1024 * 1024 }
    );

    const wavBuffer = await fs.promises.readFile(outputPath);
    const wavefileMod = await import("wavefile");
    const WaveFileCtor =
      wavefileMod.WaveFile ??
      (wavefileMod.default as unknown as { WaveFile: typeof wavefileMod.WaveFile })?.WaveFile;
    const wav = new WaveFileCtor(wavBuffer);
    wav.toBitDepth("32f");
    wav.toSampleRate(16000);

    const samples = wav.getSamples(false, Float32Array) as unknown;
    if (samples instanceof Float32Array) {
      return samples;
    }
    if (Array.isArray(samples) && samples.length > 0) {
      const first = samples[0];
      if (first instanceof Float32Array) {
        return first;
      }
      return Float32Array.from(first as ArrayLike<number>);
    }
    throw new Error("Decoded WAV contained no audio samples.");
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function getWhisperTranscriber(): Promise<AutomaticSpeechRecognitionPipeline> {
  if (process.env.DISABLE_LOCAL_WHISPER === "true") {
    throw new Error("Local Whisper is disabled on this server (DISABLE_LOCAL_WHISPER=true).");
  }

  if (!transcriberPromise) {
    const modelId =
      process.env.LOCAL_WHISPER_MODEL?.trim() || DEFAULT_LOCAL_WHISPER_MODEL;

    transcriberPromise = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.cacheDir = path.join(os.tmpdir(), "briefready-hf-cache");
      if (env?.backends?.onnx?.wasm) {
        env.backends.onnx.wasm.numThreads = 1;
      }

      return (pipeline("automatic-speech-recognition", modelId, {
        dtype: "q8",
        session_options: {
          intraOpNumThreads: 1,
          interOpNumThreads: 1,
          enableCpuMemArena: false,
          enableMemPattern: false,
        },
      }) as Promise<AutomaticSpeechRecognitionPipeline>);
    })().catch((error) => {
      transcriberPromise = null;
      throw error;
    });
  }
  return transcriberPromise;
}

export async function transcribeWithLocalWhisper(
  audioBuffer: Buffer,
  mimeType: string,
  fileName?: string
): Promise<string> {
  if (process.env.DISABLE_LOCAL_WHISPER === "true") {
    throw new Error("Local Whisper is disabled on this server (DISABLE_LOCAL_WHISPER=true).");
  }
  const pcmAudio = await decodeAudioToFloat32Mono16k(
    audioBuffer,
    mimeType,
    fileName
  );

  if (pcmAudio.length === 0) {
    return "";
  }

  const transcriber = await getWhisperTranscriber();
  const output = await transcriber(pcmAudio, {
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: false,
  });

  const text = Array.isArray(output)
    ? output.map((part) => part.text ?? "").join(" ")
    : (output as { text?: string }).text ?? "";

  const normalized = text.replace(/\s+/g, " ").trim();
  if (/^\[(?:blank_audio|silence|no_speech|music)\]$/i.test(normalized)) {
    return "";
  }
  return normalized;
}
