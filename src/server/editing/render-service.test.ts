import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { resolveFfmpeg } from "@/server/local-processing/ffmpeg";

vi.mock("@/server/local-processing/render/auto-reel/engine", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/local-processing/render/auto-reel/engine")>();
  return { ...actual, runAutoReelRender: vi.fn() };
});

vi.mock("@/server/local-processing/render/engine", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/local-processing/render/engine")>();
  return { ...actual, runLocalCompositionRender: vi.fn() };
});

import { runAutoReelRender } from "@/server/local-processing/render/auto-reel/engine";
import { runLocalCompositionRender } from "@/server/local-processing/render/engine";
import { createProject, setProjectTranscript, updateProject } from "./projects";
import { runUploadedProjectRender, runWorkspaceProjectRender } from "./render-service";
import { resolveWorkspaceRoots } from "./workspace";
import type { Transcript } from "@/features/rendering/contracts";

const execFileAsync = promisify(execFile);
const originalDataDir = process.env.ZETTA_DATA_DIR;
let tempDir = "";
let workspace = "";
let roots: string[] = [];

const mockedAutoReel = vi.mocked(runAutoReelRender);
const mockedLegacy = vi.mocked(runLocalCompositionRender);

const TRANSCRIPT: Transcript = {
  language: "en",
  model: "fixture",
  segments: [
    {
      id: "s1",
      text: "Good teachers bring out the best in students.",
      startMs: 0,
      endMs: 1000,
      words: [
        { text: "Good", startMs: 0, endMs: 200 },
        { text: "teachers", startMs: 200, endMs: 500 },
        { text: "bring", startMs: 500, endMs: 750 },
        { text: "out", startMs: 750, endMs: 900 },
        { text: "the", startMs: 900, endMs: 950 },
        { text: "best", startMs: 950, endMs: 1000 },
      ],
    },
  ],
};

function fakeRecord(name: string) {
  return {
    id: "r-test1234567890abc",
    fileName: `${name}.mp4`,
    url: "/api/renders/r-test1234567890abc/file",
    styleId: "billboard",
    styleName: "Auto Reel",
    createdAt: new Date().toISOString(),
    durationMs: 1000,
    sourceDurationMs: 500,
    width: 1080,
    height: 1920,
    fps: 30,
    sizeBytes: 1234,
    specHash: "test1234567890abc",
    sourceName: "clip.mp4",
    projectName: name,
  };
}

function uploadProject(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    name: "Uploaded Reel",
    styleId: "billboard",
    typography: { fontId: "anton", uppercase: true, scale: 1 },
    palette: { background: "#1a100d", foreground: "#f7f0e4", accent: "#ff5a2a", presetId: "ember" },
    output: { aspect: "9:16", resolution: "1080p", fps: 30, container: "mp4" },
    overlayEnabled: true,
    script: "",
    transcript: TRANSCRIPT,
    transcriptSource: null,
    phraseEdits: {},
    phraseMode: "auto",
    lastRender: null,
    media: [
      { id: "m-video", kind: "video", fileName: "talk.mp4", mimeType: "video/mp4", path: "talk.mp4" },
      { id: "m-image", kind: "image", fileName: "frame.jpg", mimeType: "image/jpeg", path: "frame.jpg" },
      { id: "m-audio", kind: "audio", fileName: "track.mp3", mimeType: "audio/mpeg", path: "track.mp3" },
    ],
    timeline: null,
    recipeParams: { intensity: 1 },
    ...patch,
  };
}

beforeAll(async () => {
  await mkdir("/tmp/opencode", { recursive: true });
  tempDir = await mkdtemp(path.join("/tmp/opencode", "zetta-render-service-"));
  workspace = path.join(tempDir, "workspace");
  await mkdir(workspace, { recursive: true });
  process.env.ZETTA_DATA_DIR = path.join(tempDir, "data");
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg.available || !ffmpeg.path) throw new Error("Bundled FFmpeg is required.");
  await execFileAsync(ffmpeg.path, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=160x284:rate=30:duration=0.5",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    path.join(workspace, "talk.mp4"),
  ]);
  await execFileAsync(ffmpeg.path, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "color=c=0xE85D3F:s=160x160",
    "-frames:v",
    "1",
    path.join(workspace, "frame.jpg"),
  ]);
  await execFileAsync(ffmpeg.path, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=0.5",
    path.join(workspace, "track.mp3"),
  ]);
  roots = await resolveWorkspaceRoots([workspace]);
}, 60_000);

afterAll(async () => {
  if (originalDataDir === undefined) delete process.env.ZETTA_DATA_DIR;
  else process.env.ZETTA_DATA_DIR = originalDataDir;
  await rm(tempDir, { recursive: true, force: true });
});

beforeEach(() => {
  mockedAutoReel.mockReset();
  mockedLegacy.mockReset();
});

describe("shared render-service Auto Reel dispatch", () => {
  it("maps uploaded Auto Reel projects to the shared Auto Reel engine", async () => {
    mockedAutoReel.mockResolvedValue({ record: fakeRecord("auto-reel") } as never);
    const uploads = new Map([
      ["m-video", { filePath: "/tmp/up/talk.mp4", fileName: "talk.mp4", mimeType: "video/mp4", sizeBytes: 10 }],
      ["m-image", { filePath: "/tmp/up/frame.jpg", fileName: "frame.jpg", mimeType: "image/jpeg", sizeBytes: 5 }],
      ["m-audio", { filePath: "/tmp/up/track.mp3", fileName: "track.mp3", mimeType: "audio/mpeg", sizeBytes: 7 }],
    ]);
    const emit = vi.fn();
    const controller = new AbortController();
    const record = await runUploadedProjectRender({
      project: uploadProject({
        autoReel: {
          enabled: true,
          brief: "Warm editorial proof",
          mainMediaId: "m-video",
          musicMediaId: "m-audio",
          supportingMediaIds: ["m-image"],
        },
      }),
      uploads,
      ffmpegPath: "/bin/ffmpeg-test",
      fontsDir: "/fonts-test",
      signal: controller.signal,
      emit,
    });

    expect(record.id).toBe("r-test1234567890abc");
    expect(mockedLegacy).not.toHaveBeenCalled();
    expect(mockedAutoReel).toHaveBeenCalledTimes(1);
    const input = mockedAutoReel.mock.calls[0][0];
    expect(input).toMatchObject({
      inputPath: "/tmp/up/talk.mp4",
      musicPath: "/tmp/up/track.mp3",
      musicFileName: "track.mp3",
      brief: "Warm editorial proof",
      projectName: "Uploaded Reel",
      ffmpegPath: "/bin/ffmpeg-test",
      fontsDir: "/fonts-test",
      transcript: TRANSCRIPT,
    });
    expect(input.signal).toBe(controller.signal);
    expect(input.emit).toBe(emit);
    expect(input.supporting).toEqual([
      {
        assetId: "m-image",
        filePath: "/tmp/up/frame.jpg",
        fileName: "frame.jpg",
        kind: "image",
      },
    ]);
  });

  it("uses inferred supporting media and leaves the legacy uploaded render path unchanged without autoReel", async () => {
    mockedAutoReel.mockResolvedValue({ record: fakeRecord("auto-reel") } as never);
    const uploads = new Map([
      ["m-video", { filePath: "/tmp/up/talk.mp4", fileName: "talk.mp4", mimeType: "video/mp4", sizeBytes: 10 }],
      ["m-image", { filePath: "/tmp/up/frame.jpg", fileName: "frame.jpg", mimeType: "image/jpeg", sizeBytes: 5 }],
      ["m-audio", { filePath: "/tmp/up/track.mp3", fileName: "track.mp3", mimeType: "audio/mpeg", sizeBytes: 7 }],
    ]);
    await runUploadedProjectRender({
      project: uploadProject({ autoReel: { enabled: true } }),
      uploads,
      signal: new AbortController().signal,
      emit: vi.fn(),
    });
    expect(mockedAutoReel.mock.calls[0][0].supporting).toEqual([
      {
        assetId: "m-image",
        filePath: "/tmp/up/frame.jpg",
        fileName: "frame.jpg",
        kind: "image",
      },
    ]);
    expect(mockedAutoReel.mock.calls[0][0].musicPath).toBeNull();

    mockedAutoReel.mockClear();
    mockedLegacy.mockResolvedValue(fakeRecord("legacy") as never);
    const legacy = await runUploadedProjectRender({
      project: uploadProject({
        autoReel: { enabled: false },
        timeline: {
          segments: [
            { id: "seg-01", mediaId: "m-video", sourceStartMs: 0, sourceEndMs: 500, transition: "cut" },
          ],
          audio: [],
          captions: [],
          titles: [],
          graphics: [],
          soundBed: false,
        },
      }),
      uploads,
      ffmpegPath: "/bin/ffmpeg-test",
      fontsDir: "/fonts-test",
      signal: new AbortController().signal,
      emit: vi.fn(),
    });
    expect(legacy.id).toBe("r-test1234567890abc");
    expect(mockedAutoReel).not.toHaveBeenCalled();
    expect(mockedLegacy).toHaveBeenCalledTimes(1);
    const legacyInput = mockedLegacy.mock.calls[0][0];
    expect(legacyInput.ffmpegPath).toBe("/bin/ffmpeg-test");
    expect(legacyInput.media).toHaveLength(3);
    expect(legacyInput.media.find((item) => item.id === "m-video")).toMatchObject({
      filePath: "/tmp/up/talk.mp4",
      kind: "video",
    });
  });

  it("resolves workspace Auto Reel media through the same engine and keeps workspace legacy renders untouched", async () => {
    const created = await createProject(
      {
        name: "Workspace Reel",
        styleId: "billboard",
        mediaPaths: ["talk.mp4", "frame.jpg", "track.mp3"],
      },
      roots,
    );
    expect(created.media?.map((asset) => asset.kind)).toEqual(["video", "image", "audio"]);
    const projectId = created.id as string;

    const withReel = await updateProject(projectId, {
      plan: {
        autoReel: {
          enabled: true,
          brief: "Cool midnight proof",
          mainMediaId: "m-1",
          musicMediaId: "m-3",
          supportingMediaIds: ["m-2"],
        },
      },
    });
    expect(withReel.autoReel?.enabled).toBe(true);
    await setProjectTranscript(projectId, TRANSCRIPT, "talk.mp4");

    mockedAutoReel.mockResolvedValue({ record: fakeRecord("workspace-reel") } as never);
    const emit = vi.fn();
    const controller = new AbortController();
    const record = await runWorkspaceProjectRender({
      projectId,
      roots,
      ffmpegPath: "/bin/ffmpeg-workspace",
      fontsDir: "/fonts-workspace",
      signal: controller.signal,
      emit,
    });
    expect(record.id).toBe("r-test1234567890abc");
    expect(mockedLegacy).not.toHaveBeenCalled();
    expect(mockedAutoReel).toHaveBeenCalledTimes(1);
    const input = mockedAutoReel.mock.calls[0][0];
    expect(input.inputPath).toBe(path.join(workspace, "talk.mp4"));
    expect(input.musicPath).toBe(path.join(workspace, "track.mp3"));
    expect(input.musicFileName).toBe("track.mp3");
    expect(input.brief).toBe("Cool midnight proof");
    expect(input.projectName).toBe("Workspace Reel");
    expect(input.ffmpegPath).toBe("/bin/ffmpeg-workspace");
    expect(input.fontsDir).toBe("/fonts-workspace");
    expect(input.transcript).toEqual(TRANSCRIPT);
    expect(input.signal).toBe(controller.signal);
    expect(input.emit).toBe(emit);
    expect(input.supporting).toEqual([
      {
        assetId: "m-2",
        filePath: path.join(workspace, "frame.jpg"),
        fileName: "frame.jpg",
        kind: "image",
      },
    ]);

    mockedAutoReel.mockClear();
    mockedLegacy.mockResolvedValue(fakeRecord("workspace-legacy") as never);
    await updateProject(projectId, {
      plan: {
        autoReel: { enabled: false },
        timeline: {
          segments: [
            { id: "seg-01", mediaId: "m-1", sourceStartMs: 0, sourceEndMs: 400, transition: "cut" },
          ],
          audio: [],
          captions: [],
          titles: [],
          graphics: [],
          soundBed: false,
        },
      },
    });
    const legacy = await runWorkspaceProjectRender({
      projectId,
      roots,
      ffmpegPath: "/bin/ffmpeg-workspace",
      fontsDir: "/fonts-workspace",
      signal: new AbortController().signal,
      emit: vi.fn(),
    });
    expect(legacy.id).toBe("r-test1234567890abc");
    expect(mockedAutoReel).not.toHaveBeenCalled();
    expect(mockedLegacy).toHaveBeenCalledTimes(1);
    expect(mockedLegacy.mock.calls[0][0].media.map((item) => item.id)).toEqual(["m-1"]);
    expect(mockedLegacy.mock.calls[0][0].media[0].filePath).toBe(path.join(workspace, "talk.mp4"));
  }, 30_000);
});
