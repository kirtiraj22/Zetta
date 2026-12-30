import { describe, expect, it } from "vitest";
import { isNoAudioErrorOutput } from "./ffmpeg";
import { sanitizeSourceName } from "./transcribe";

describe("isNoAudioErrorOutput", () => {
  it("recognises ffmpeg's real no-audio output even when the last line is generic", () => {
    const stderr = [
      "[out#0/wav @ 0x1e3a5940] Output file does not contain any stream",
      "Error opening output file /tmp/audio.wav.",
      "Error opening output files: Invalid argument",
    ].join("\n");
    expect(isNoAudioErrorOutput(stderr)).toBe(true);
    expect(isNoAudioErrorOutput("Stream map '0:a:0' matches no streams.")).toBe(true);
  });

  it("does not classify corrupt or unsupported input as no-audio", () => {
    expect(isNoAudioErrorOutput("Invalid data found when processing input")).toBe(false);
    expect(isNoAudioErrorOutput("Unknown decoder 'xyz'")).toBe(false);
  });
});

describe("sanitizeSourceName", () => {
  it("strips directory segments and control characters", () => {
    expect(sanitizeSourceName("../../evil/clip\u0000 name.webm")).toBe("clip name.webm");
    expect(sanitizeSourceName("C:\\Users\\me\\C:\\clip.mp4")).toBe("clip.mp4");
    expect(sanitizeSourceName("..\\..\\")).toBe("clip");
    expect(sanitizeSourceName(null)).toBe("clip");
    expect(sanitizeSourceName("   ")).toBe("clip");
  });
});
