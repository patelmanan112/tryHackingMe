import wavefilePkg from "wavefile";
import { describe, expect, it } from "vitest";
import { decodeAudioToFloat32Mono16k } from "../server/services/localWhisper.js";

const { WaveFile } = wavefilePkg;

describe("decodeAudioToFloat32Mono16k", () => {
  it("normalizes an arbitrary WAV buffer to 16kHz mono Float32 PCM using ffmpeg-static", async () => {
    // 44.1kHz stereo synthetic 0.2s WAV buffer
    const sampleRate = 44100;
    const lengthPerChannel = Math.floor(sampleRate * 0.2);
    const left = new Int16Array(lengthPerChannel);
    const right = new Int16Array(lengthPerChannel);
    for (let i = 0; i < lengthPerChannel; i++) {
      const val = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 4000);
      left[i] = val;
      right[i] = val;
    }

    const wav = new WaveFile();
    wav.fromScratch(2, sampleRate, "16", [left, right]);
    const inputBuffer = Buffer.from(wav.toBuffer());

    const pcm = await decodeAudioToFloat32Mono16k(
      inputBuffer,
      "audio/wav",
      "stereo-call.wav"
    );

    expect(pcm).toBeInstanceOf(Float32Array);
    // ~0.2s at 16,000 Hz => ~3200 samples
    expect(pcm.length).toBeGreaterThan(2800);
    expect(pcm.length).toBeLessThan(3600);
  }, 15000);
});
