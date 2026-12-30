import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_WHISPER_MODEL } from "./model-catalog";
import { getManagedModelPath, getManagedWhisperBinaryPath } from "./paths";
import { getTranscriptionRuntimeStatus } from "./runtime";

const ENV_KEYS = [
  "ZETTA_DATA_DIR",
  "WHISPER_BIN_PATH",
  "WHISPER_MODEL_PATH",
  "FFMPEG_PATH",
  "WHISPER_LANGUAGE",
  "WHISPER_THREADS",
] as const;

const linuxX64 = process.platform === "linux" && process.arch === "x64";
const managedIt = linuxX64 ? it : it.skip;

let tempRoot: string;
let originalEnv: Record<string, string | undefined>;

function writeExecutable(filePath: string): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, "#!/bin/sh\nexit 0\n");
  chmodSync(filePath, 0o755);
}

function writeSparseModel(filePath: string, size: number): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, "");
  truncateSync(filePath, size);
}

beforeEach(() => {
  originalEnv = {};
  for (const key of ENV_KEYS) originalEnv[key] = process.env[key];
  for (const key of ENV_KEYS) delete process.env[key];
  tempRoot = mkdtempSync(path.join(os.tmpdir(), "zetta-runtime-test-"));
  process.env.ZETTA_DATA_DIR = path.join(tempRoot, "data");
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  rmSync(tempRoot, { recursive: true, force: true });
});

describe("getTranscriptionRuntimeStatus", () => {
  it("reports missing assets without creating the data dir or downloading", () => {
    const dataDir = path.join(tempRoot, "never-created");
    process.env.ZETTA_DATA_DIR = dataDir;

    const status = getTranscriptionRuntimeStatus();

    expect(status.ready).toBe(false);
    expect(existsSync(dataDir)).toBe(false);
    expect(status.ffmpeg.available).toBe(true);
    expect(status.ffmpeg.source).toBe("bundled");
    expect(status.whisper.binary.available).toBe(false);
    expect(status.whisper.model.available).toBe(false);
    expect(status.downloads.model.needed).toBe(true);
    if (linuxX64) {
      expect(status.downloads.engine.supported).toBe(true);
      expect(status.downloads.engine.needed).toBe(true);
      expect(status.issues.map((issue) => issue.code)).toContain("whisper-binary-missing");
    }
    expect(status.issues.map((issue) => issue.code)).toContain("model-missing");
  });

  it("reports invalid environment overrides honestly", () => {
    process.env.WHISPER_BIN_PATH = path.join(tempRoot, "missing-bin");
    process.env.WHISPER_MODEL_PATH = path.join(tempRoot, "missing-model.bin");
    process.env.FFMPEG_PATH = path.join(tempRoot, "missing-ffmpeg");

    const status = getTranscriptionRuntimeStatus();

    expect(status.ready).toBe(false);
    expect(status.ffmpeg).toMatchObject({ available: false, source: "env" });
    expect(status.whisper.binary).toMatchObject({
      available: false,
      source: "env",
      envOverride: true,
    });
    expect(status.whisper.model).toMatchObject({
      available: false,
      source: "env",
      envOverride: true,
    });
    expect(status.downloads.engine.needed).toBe(false);
    expect(status.downloads.model.supported).toBe(false);
    expect(status.downloads.model.needed).toBe(false);
    expect(status.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ component: "ffmpeg", actionable: "env" }),
        expect.objectContaining({ component: "whisper", actionable: "env" }),
        expect.objectContaining({ component: "model", actionable: "env" }),
      ]),
    );
  });

  it("accepts explicit env overrides without requiring managed downloads", () => {
    const binPath = path.join(tempRoot, "custom", "whisper-cli");
    const modelPath = path.join(tempRoot, "custom", "my-model.bin");
    writeExecutable(binPath);
    mkdirSync(path.dirname(modelPath), { recursive: true });
    writeFileSync(modelPath, "fake-model-bytes");
    process.env.WHISPER_BIN_PATH = binPath;
    process.env.WHISPER_MODEL_PATH = modelPath;
    process.env.WHISPER_LANGUAGE = "FR-ca";
    process.env.WHISPER_THREADS = "2";

    const status = getTranscriptionRuntimeStatus();

    expect(status.ready).toBe(true);
    expect(status.whisper.binary).toMatchObject({
      available: true,
      source: "env",
      path: binPath,
      envOverride: true,
    });
    expect(status.whisper.model).toMatchObject({
      available: true,
      source: "env",
      path: modelPath,
      id: "my-model.bin",
      label: "Custom Whisper model (my-model.bin)",
      sizeBytes: 16,
      envOverride: true,
    });
    expect(status.whisper.language).toBe("fr-ca");
    expect(status.whisper.threads).toBe(2);
    expect(status.downloads.engine.needed).toBe(false);
    expect(status.downloads.model.supported).toBe(false);
    expect(status.issues).toEqual([]);
  });

  managedIt("recognises a verified managed engine and exact-size model as ready", () => {
    const binPath = getManagedWhisperBinaryPath();
    const modelPath = getManagedModelPath(DEFAULT_WHISPER_MODEL.fileName);
    writeExecutable(binPath);
    writeSparseModel(modelPath, DEFAULT_WHISPER_MODEL.sizeBytes);

    const status = getTranscriptionRuntimeStatus();

    expect(status.ready).toBe(true);
    expect(status.whisper.binary).toMatchObject({ available: true, source: "managed", path: binPath });
    expect(status.whisper.model).toMatchObject({
      available: true,
      source: "managed",
      path: modelPath,
      id: DEFAULT_WHISPER_MODEL.id,
      sizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
      expectedSizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
    });
    expect(status.downloads.engine.needed).toBe(false);
    expect(status.downloads.model.needed).toBe(false);
    expect(status.issues).toEqual([]);
    expect(status.whisper.threads).toBeGreaterThanOrEqual(1);
    expect(status.whisper.threads).toBeLessThanOrEqual(4);
  });

  managedIt("flags an incomplete managed model as re-downloadable", () => {
    const binPath = getManagedWhisperBinaryPath();
    const modelPath = getManagedModelPath(DEFAULT_WHISPER_MODEL.fileName);
    writeExecutable(binPath);
    writeSparseModel(modelPath, 1024);

    const status = getTranscriptionRuntimeStatus();

    expect(status.ready).toBe(false);
    expect(status.whisper.model).toMatchObject({
      available: false,
      source: "managed",
      sizeBytes: 1024,
      expectedSizeBytes: DEFAULT_WHISPER_MODEL.sizeBytes,
    });
    expect(status.downloads.engine.needed).toBe(false);
    expect(status.downloads.model.needed).toBe(true);
    expect(status.issues).toEqual([
      expect.objectContaining({ component: "model", code: "model-invalid", actionable: "download" }),
    ]);
  });

  managedIt("requests only the missing engine when the model is already present", () => {
    const modelPath = getManagedModelPath(DEFAULT_WHISPER_MODEL.fileName);
    writeSparseModel(modelPath, DEFAULT_WHISPER_MODEL.sizeBytes);

    const status = getTranscriptionRuntimeStatus();

    expect(status.ready).toBe(false);
    expect(status.whisper.model.available).toBe(true);
    expect(status.whisper.binary.available).toBe(false);
    expect(status.downloads.engine.needed).toBe(true);
    expect(status.downloads.model.needed).toBe(false);
    expect(status.issues).toEqual([
      expect.objectContaining({
        component: "whisper",
        code: "whisper-binary-missing",
        actionable: "download",
      }),
    ]);
  });
});
