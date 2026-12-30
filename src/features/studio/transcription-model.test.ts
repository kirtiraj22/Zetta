import { describe, expect, it } from "vitest";
import type { Transcript } from "@/features/rendering/contracts";
import type { LocalTranscriptionRuntimeStatus } from "@/features/processing/contracts";
import type { TranscriptionJobSnapshot, TranscriptionSetupSnapshot } from "./transcription-model";
import { buildTranscriptionUiModel } from "./transcription-model";

const idleJob: TranscriptionJobSnapshot = {
  phase: "idle",
  sourceKey: null,
  stageMessage: null,
  progress: null,
  error: null,
};

const idleSetup: TranscriptionSetupSnapshot = {
  active: false,
  progress: null,
  message: null,
  error: null,
};

function makeRuntime(ready: boolean): LocalTranscriptionRuntimeStatus {
  return {
    ready,
    platform: { name: "linux", arch: "x64", managedInstallSupported: true },
    ffmpeg: { available: true, source: "bundled", path: "/ffmpeg", error: null },
    whisper: {
      binary: {
        available: ready,
        source: ready ? "managed" : null,
        path: ready ? "/whisper-cli" : null,
        error: ready ? null : "missing",
        envOverride: false,
      },
      model: {
        available: ready,
        source: ready ? "managed" : null,
        path: ready ? "/model.bin" : null,
        id: "tiny.en-q5_1",
        label: "Whisper tiny.en (q5_1)",
        sizeBytes: ready ? 32_166_155 : 0,
        expectedSizeBytes: 32_166_155,
        error: ready ? null : "missing",
        envOverride: false,
      },
      language: "en",
      threads: 4,
    },
    downloads: {
      engine: {
        supported: true,
        needed: !ready,
        label: "whisper.cpp",
        sizeBytes: 10_413_708,
      },
      model: {
        supported: true,
        needed: !ready,
        label: "Whisper tiny.en (q5_1)",
        sizeBytes: 32_166_155,
        fileName: "ggml-tiny.en-q5_1.bin",
      },
    },
    issues: ready
      ? []
      : [
          {
            component: "whisper",
            code: "whisper-binary-missing",
            message: "missing",
            actionable: "download",
          },
        ],
  };
}

const transcript: Transcript = {
  language: "en",
  model: "tiny.en-q5_1",
  segments: [
    {
      id: "s1",
      text: "Hello world.",
      startMs: 0,
      endMs: 900,
      words: [
        { text: "Hello", startMs: 0, endMs: 400 },
        { text: "world.", startMs: 400, endMs: 900 },
      ],
    },
  ],
};

const base = {
  runtime: null,
  runtimeLoading: false,
  runtimeError: null,
  job: idleJob,
  setup: idleSetup,
  transcript: null,
  transcriptSource: null,
  hasClip: false,
  sourceKey: null,
};

describe("buildTranscriptionUiModel", () => {
  it("reports checking until runtime status arrives", () => {
    const model = buildTranscriptionUiModel({ ...base, runtimeLoading: true });
    expect(model.status).toBe("checking");
  });

  it("reports needs-setup without a clip when runtime is not ready", () => {
    const model = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(false),
    });
    expect(model.status).toBe("needs-setup");
    expect(model.runtime?.downloads.engine.needed).toBe(true);
  });

  it("reports idle when runtime is ready and there is no clip", () => {
    const model = buildTranscriptionUiModel({ ...base, runtime: makeRuntime(true) });
    expect(model.status).toBe("idle");
  });

  it("surfaces checking and processing stages for the active clip", () => {
    const checking = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(true),
      hasClip: true,
      sourceKey: "clip:1:1",
      job: { ...idleJob, phase: "checking", sourceKey: "clip:1:1" },
    });
    expect(checking.status).toBe("checking");
    expect(checking.stageMessage).toBe("Checking local speech tools…");

    const processing = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(true),
      hasClip: true,
      sourceKey: "clip:1:1",
      job: {
        ...idleJob,
        phase: "processing",
        sourceKey: "clip:1:1",
        stageMessage: "Transcribing locally with whisper.cpp…",
        progress: 0.42,
      },
    });
    expect(processing.status).toBe("processing");
    expect(processing.progress).toBe(0.42);
    expect(processing.stageMessage).toBe("Transcribing locally with whisper.cpp…");
  });

  it("reports needs-setup when a selected clip needs setup", () => {
    const model = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(false),
      hasClip: true,
      sourceKey: "clip:1:1",
      job: { ...idleJob, phase: "needs-setup", sourceKey: "clip:1:1" },
    });
    expect(model.status).toBe("needs-setup");
  });

  it("reports complete only when the saved transcript matches the loaded clip", () => {
    const matching = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(true),
      hasClip: true,
      sourceKey: "clip:1:1",
      transcript,
      transcriptSource: { key: "clip:1:1", fileName: "clip.mp4" },
    });
    expect(matching.status).toBe("complete");
    expect(matching.wordCount).toBe(2);
    expect(matching.clipMatchesTranscript).toBe(true);

    const differentClip = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(true),
      hasClip: true,
      sourceKey: "other:1:1",
      transcript,
      transcriptSource: { key: "clip:1:1", fileName: "clip.mp4" },
    });
    expect(differentClip.status).toBe("idle");
    expect(differentClip.clipMatchesTranscript).toBe(false);
  });

  it("reports saved transcript when no clip is loaded", () => {
    const model = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(true),
      transcript,
      transcriptSource: { key: "clip:1:1", fileName: "clip.mp4" },
    });
    expect(model.status).toBe("saved");
    expect(model.wordCount).toBe(2);
  });

  it("surfaces job errors and runtime network errors", () => {
    const jobError = buildTranscriptionUiModel({
      ...base,
      runtime: makeRuntime(true),
      hasClip: true,
      sourceKey: "clip:1:1",
      job: {
        ...idleJob,
        phase: "error",
        sourceKey: "clip:1:1",
        error: { code: "no-audio", message: "No audio track was found." },
      },
    });
    expect(jobError.status).toBe("error");
    expect(jobError.errorCode).toBe("no-audio");
    expect(jobError.errorMessage).toBe("No audio track was found.");

    const networkError = buildTranscriptionUiModel({
      ...base,
      runtimeError: "Could not reach the local processing server.",
    });
    expect(networkError.status).toBe("error");
    expect(networkError.errorCode).toBe("network");
  });
});
