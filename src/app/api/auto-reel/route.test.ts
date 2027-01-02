import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";

vi.mock("@/server/local-processing/render/auto-reel/engine", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/local-processing/render/auto-reel/engine")>();
  return { ...actual, runAutoReelRender: vi.fn() };
});

import { POST } from "./route";
import {
  AutoReelRenderError,
  runAutoReelRender,
  type AutoReelRenderInput,
} from "@/server/local-processing/render/auto-reel/engine";

const originalDataDir = process.env.ZETTA_DATA_DIR;
let tempDir = "";
const mockedRun = vi.mocked(runAutoReelRender);

const TRANSCRIPT = {
  language: "en",
  model: "fixture",
  segments: [
    {
      id: "s1",
      text: "Good teachers bring out the best in students.",
      startMs: 0,
      endMs: 1200,
      words: [
        { text: "Good", startMs: 0, endMs: 200 },
        { text: "teachers", startMs: 200, endMs: 500 },
        { text: "bring", startMs: 500, endMs: 750 },
        { text: "out", startMs: 750, endMs: 900 },
        { text: "the", startMs: 900, endMs: 1000 },
        { text: "best", startMs: 1000, endMs: 1100 },
        { text: "in", startMs: 1100, endMs: 1150 },
        { text: "students.", startMs: 1150, endMs: 1200 },
      ],
    },
  ],
};

beforeAll(async () => {
  await mkdtemp(path.join("/tmp/opencode", "zetta-auto-reel-route-")).then((dir) => {
    tempDir = dir;
  });
  process.env.ZETTA_DATA_DIR = path.join(tempDir, "data");
}, 30_000);

afterAll(async () => {
  if (originalDataDir === undefined) delete process.env.ZETTA_DATA_DIR;
  else process.env.ZETTA_DATA_DIR = originalDataDir;
  await rm(tempDir, { recursive: true, force: true });
});

beforeEach(() => {
  mockedRun.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

function formRequest(configure?: (form: FormData) => void): Request {
  const form = new FormData();
  configure?.(form);
  return new Request("http://localhost/api/auto-reel", { method: "POST", body: form });
}

async function json(response: Response): Promise<{ error?: { code: string; message: string } }> {
  return (await response.json()) as { error?: { code: string; message: string } };
}

describe("POST /api/auto-reel", () => {
  it("validates uploads, upload kinds, transcript shape and limits before calling the engine", async () => {
    const noForm = await POST(
      new Request("http://localhost/api/auto-reel", {
        method: "POST",
        body: "not multipart",
        headers: { "content-type": "text/plain" },
      }),
    );
    expect(noForm.status).toBe(400);
    expect((await json(noForm)).error?.code).toBe("invalid-request");

    const missing = await POST(formRequest((form) => form.append("brief", "No source")));
    expect(missing.status).toBe(400);
    expect((await json(missing)).error?.code).toBe("empty-source");

    const wrongSource = await POST(
      formRequest((form) => form.append("source", new File([new Uint8Array(10)], "still.jpg", { type: "image/jpeg" }))),
    );
    expect(wrongSource.status).toBe(400);
    expect((await json(wrongSource)).error?.code).toBe("invalid-request");

    const wrongMusic = await POST(
      formRequest((form) => {
        form.append("source", new File([new Uint8Array(10)], "talk.mp4", { type: "video/mp4" }));
        form.append("music", new File([new Uint8Array(10)], "cover.jpg", { type: "image/jpeg" }));
      }),
    );
    expect(wrongMusic.status).toBe(400);
    expect((await json(wrongMusic)).error?.message).toContain("music upload");

    const wrongSupporting = await POST(
      formRequest((form) => {
        form.append("source", new File([new Uint8Array(10)], "talk.mp4", { type: "video/mp4" }));
        form.append("supporting", new File([new Uint8Array(10)], "voice.mp3", { type: "audio/mpeg" }));
      }),
    );
    expect(wrongSupporting.status).toBe(400);
    expect((await json(wrongSupporting)).error?.message).toContain("must be an image or video");

    const badJson = await POST(
      formRequest((form) => {
        form.append("source", new File([new Uint8Array(10)], "talk.mp4", { type: "video/mp4" }));
        form.append("transcript", "{not-json");
      }),
    );
    expect(badJson.status).toBe(400);
    expect((await json(badJson)).error?.message).toContain("could not be read");

    const badShape = await POST(
      formRequest((form) => {
        form.append("source", new File([new Uint8Array(10)], "talk.mp4", { type: "video/mp4" }));
        form.append("transcript", JSON.stringify({ language: "en", segments: [{ text: "No words" }] }));
      }),
    );
    expect(badShape.status).toBe(400);
    expect((await json(badShape)).error?.message).toContain("timed segments");
    expect(mockedRun).not.toHaveBeenCalled();
  });

  it("persists source, music and supporting uploads, streams engine events and removes temp files", async () => {
    const capturedCalls: AutoReelRenderInput[] = [];
    let seenSourceText = "";
    let seenMusicText = "";
    let seenSupportingText = "";
    mockedRun.mockImplementation(async (input) => {
      capturedCalls.push(input);
      seenSourceText = await readFile(input.inputPath, "utf8");
      seenMusicText = input.musicPath ? await readFile(input.musicPath, "utf8") : "";
      seenSupportingText = input.supporting?.[0] ? await readFile(input.supporting[0].filePath, "utf8") : "";
      input.emit?.({ type: "stage", stage: "planning", message: "Mock planning" });
      input.emit?.({ type: "progress", progress: 0.5 });
      input.emit?.({
        type: "complete",
        render: {
          id: "r-mock1234567890abc",
          fileName: "mock.mp4",
          url: "/api/renders/r-mock1234567890abc/file",
          styleId: "billboard",
          styleName: "Auto Reel",
          createdAt: "2027-01-01T00:00:00.000Z",
          durationMs: 1000,
          sourceDurationMs: 1000,
          width: 1080,
          height: 1920,
          fps: 30,
          sizeBytes: 1000,
          specHash: "mock1234567890abc",
          sourceName: "talk.mp4",
          projectName: "My Reel",
        },
      });
      return { record: { id: "unused" } } as never;
    });

    const response = await POST(
      formRequest((form) => {
        form.append("source", new File([new TextEncoder().encode("SOURCE-DATA")], "talk.mp4", { type: "video/mp4" }));
        form.append("music", new File([new TextEncoder().encode("MUSIC-DATA")], "track.mp3", { type: "audio/mpeg" }));
        form.append("supporting", new File([new TextEncoder().encode("IMAGE-DATA")], "frame.jpg", { type: "image/jpeg" }));
        form.append("brief", "  Warm   editorial   proof ");
        form.append("projectName", "My Reel");
        form.append("transcript", JSON.stringify(TRANSCRIPT));
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    const lines = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { type: string; code?: string; progress?: number });
    expect(lines.map((line) => line.type)).toEqual(["stage", "progress", "complete"]);

    const captured = capturedCalls[0]!;
    
    expect(captured.brief).toBe("Warm editorial proof");
    expect(captured.projectName).toBe("My Reel");
    expect(captured.source).toMatchObject({ fileName: "talk.mp4", mimeType: "video/mp4", sizeBytes: 11 });
    expect(captured.musicFileName).toBe("track.mp3");
    expect(captured.transcript).toEqual(TRANSCRIPT);
    expect(captured.supporting).toEqual([
      expect.objectContaining({ assetId: "supporting-1", fileName: "frame.jpg", kind: "image" }),
    ]);
    expect(captured.fontsDir).toBe(path.join(process.cwd(), "public", "fonts"));
    expect(captured.inputPath.endsWith("/source.mp4")).toBe(true);
    expect(captured.musicPath?.endsWith("/music.mp3")).toBe(true);
    expect(captured.supporting?.[0].filePath.endsWith("/supporting-1.jpg")).toBe(true);
    expect(seenSourceText).toBe("SOURCE-DATA");
    expect(seenMusicText).toBe("MUSIC-DATA");
    expect(seenSupportingText).toBe("IMAGE-DATA");

    const workDir = path.dirname(captured.inputPath ?? "");
    expect(workDir).toContain("auto-reel-upload-");
    await expect(access(workDir)).rejects.toThrow();
  });

  it("maps structured Auto Reel errors to their real code and still cleans temp uploads", async () => {
    let sourcePath = "";
    mockedRun.mockImplementation(async (input) => {
      sourcePath = input.inputPath;
      throw new AutoReelRenderError("unsupported-source", "Auto Reel needs speech audio in the source clip.");
    });
    const response = await POST(
      formRequest((form) => {
        form.append("source", new File([new Uint8Array(16)], "silent.mp4", { type: "video/mp4" }));
      }),
    );
    expect(response.status).toBe(200);
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as { type: string; code?: string; message?: string });
    expect(events).toEqual([
      expect.objectContaining({
        type: "error",
        code: "unsupported-source",
        message: "Auto Reel needs speech audio in the source clip.",
      }),
    ]);
    await expect(access(path.dirname(sourcePath))).rejects.toThrow();
  });
});
