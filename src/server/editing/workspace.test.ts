import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  WorkspaceError,
  assertSafeWorkspacePath,
  listWorkspaceMedia,
  parseWorkspaceDirList,
  resolveWorkspaceMediaPath,
  resolveWorkspaceRoots,
} from "./workspace";

const tempDirs: string[] = [];

async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join("/tmp/opencode", prefix));
  tempDirs.push(dir);
  return dir;
}

beforeAll(async () => {
  await mkdir("/tmp/opencode", { recursive: true });
});

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function expectWorkspaceError(promise: Promise<unknown>, code: WorkspaceError["code"]) {
  await expect(promise).rejects.toBeInstanceOf(WorkspaceError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe("workspace directory configuration", () => {
  it("parses CLI/env directory lists and ignores empty entries", () => {
    expect(parseWorkspaceDirList(" /a , /b ,, ")).toEqual(["/a", "/b"]);
    expect(parseWorkspaceDirList("/a:/b")).toEqual(["/a", "/b"]);
    expect(parseWorkspaceDirList([" /a ", "", "/b"])).toEqual(["/a", "/b"]);
    expect(parseWorkspaceDirList("")).toEqual([]);
  });

  it("canonicalizes existing directories, removes duplicates and rejects missing or non-directory roots", async () => {
    const root = await tempDir("zetta-ws-root-");
    const file = path.join(root, "file.mp4");
    await writeFile(file, "x");
    const resolved = await resolveWorkspaceRoots([root, `${root}/`, root]);
    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toBe(await import("node:fs/promises").then((fs) => fs.realpath(root)));

    await expectWorkspaceError(resolveWorkspaceRoots([path.join(root, "missing")]), "invalid-workspace");
    await expectWorkspaceError(resolveWorkspaceRoots([file]), "invalid-workspace");
  });
});

describe("workspace media containment", () => {
  it("resolves safe nested media paths and probes only supported kinds", async () => {
    const root = await tempDir("zetta-ws-safe-");
    await mkdir(path.join(root, "clips"), { recursive: true });
    await writeFile(path.join(root, "clips", "take.mp4"), "fake mp4");
    await writeFile(path.join(root, "photo.JPG"), "fake jpg");
    await writeFile(path.join(root, "notes.txt"), "not media");

    const video = await resolveWorkspaceMediaPath("./clips/take.mp4", [root]);
    expect(video.kind).toBe("video");
    expect(video.relativePath).toBe("clips/take.mp4");
    expect(video.absolutePath).toBe(path.join(await import("node:fs/promises").then((fs) => fs.realpath(root)), "clips/take.mp4"));
    expect((await resolveWorkspaceMediaPath("photo.JPG", [root])).kind).toBe("image");

    await expectWorkspaceError(resolveWorkspaceMediaPath("notes.txt", [root]), "not-media");
    await expectWorkspaceError(resolveWorkspaceMediaPath("missing.mp4", [root]), "not-found");
    await expectWorkspaceError(resolveWorkspaceMediaPath("clips/take.mp4", []), "workspace-not-configured");
  });

  it("rejects traversal, absolute, backslash, NUL and missing paths before touching disk", async () => {
    const root = await tempDir("zetta-ws-bad-");
    for (const bad of [
      "../outside.mp4",
      "clips/../../outside.mp4",
      "/etc/passwd",
      "C:/clip.mp4",
      "clips\\take.mp4",
      "clips//take.mp4",
      "bad\0.mp4",
    ]) {
      await expectWorkspaceError(resolveWorkspaceMediaPath(bad, [root]), "unsafe-path");
    }
    expect(() => assertSafeWorkspacePath("")).toThrowError(WorkspaceError);
  });

  it("rejects symlinked files and directories that escape a workspace root", async () => {
    const root = await tempDir("zetta-ws-root-");
    const outside = await tempDir("zetta-ws-outside-");
    await writeFile(path.join(outside, "secret.mp4"), "outside");
    await mkdir(path.join(root, "linked-dir"));
    await writeFile(path.join(root, "linked-dir", "inside.mp4"), "inside");
    await symlink(path.join(outside, "secret.mp4"), path.join(root, "escape.mp4"));
    await symlink(outside, path.join(root, "escape-dir"));
    await symlink(path.join(root, "linked-dir", "inside.mp4"), path.join(root, "linked-dir", "safe-inside.mp4"));

    await expectWorkspaceError(resolveWorkspaceMediaPath("escape.mp4", [root]), "unsafe-path");
    await expectWorkspaceError(resolveWorkspaceMediaPath("escape-dir/secret.mp4", [root]), "unsafe-path");
    // A symlink that still resolves inside the workspace stays usable.
    const safe = await resolveWorkspaceMediaPath("linked-dir/safe-inside.mp4", [root]);
    expect(safe.absolutePath).toContain(path.join(root, "linked-dir"));
    expect(safe.kind).toBe("video");
  });

  it("rejects directories even when their name has a media extension", async () => {
    const root = await tempDir("zetta-ws-dir-");
    await mkdir(path.join(root, "folder.mp4"));
    await expectWorkspaceError(resolveWorkspaceMediaPath("folder.mp4", [root]), "not-a-file");
  });
});

describe("workspace listing", () => {
  it("lists only safe regular media files, skipping hidden folders and escaping symlinks", async () => {
    const root = await tempDir("zetta-ws-list-");
    const outside = await tempDir("zetta-ws-list-out-");
    await mkdir(path.join(root, "clips", "day1"), { recursive: true });
    await mkdir(path.join(root, ".hidden"), { recursive: true });
    await mkdir(path.join(root, "node_modules"), { recursive: true });
    await writeFile(path.join(root, "clips", "day1", "take.mp4"), "a");
    await writeFile(path.join(root, "photo.PNG"), "b");
    await writeFile(path.join(root, "notes.txt"), "c");
    await writeFile(path.join(root, ".hidden", "hidden.mp4"), "d");
    await writeFile(path.join(root, "node_modules", "ignored.mp4"), "e");
    await writeFile(path.join(outside, "secret.mp4"), "f");
    await symlink(path.join(outside, "secret.mp4"), path.join(root, "escape.mp4"));
    await symlink(outside, path.join(root, "escape-dir"));

    const items = await listWorkspaceMedia([root]);
    expect(items.map((item) => item.path).sort()).toEqual(["clips/day1/take.mp4", "photo.PNG"]);
    expect(items.find((item) => item.path === "photo.PNG")?.kind).toBe("image");

    const limited = await listWorkspaceMedia([root], { limit: 1 });
    expect(limited).toHaveLength(1);
    await expectWorkspaceError(listWorkspaceMedia([]), "workspace-not-configured");
  });
});
