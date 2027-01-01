/**
 * Explicit workspace media access for the local MCP/host service.
 *
 * Only directories configured via ZETTA_WORKSPACE_DIRS (or an explicit CLI
 * argument) can be read. Paths are workspace-relative, canonicalised with
 * realpath and checked for containment so `..` segments and symlinks cannot
 * escape a configured root. Browser uploads never use this module.
 */

import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import type { MediaKind } from "@/features/editing/contracts";
import {
  isSafeRelativeMediaPath,
  mediaKindFromPath,
} from "@/features/editing/validation";

export type WorkspaceErrorCode =
  | "workspace-not-configured"
  | "invalid-workspace"
  | "invalid-path"
  | "unsafe-path"
  | "not-found"
  | "not-media"
  | "not-a-file";

export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode;

  constructor(code: WorkspaceErrorCode, message: string) {
    super(message);
    this.name = "WorkspaceError";
    this.code = code;
  }
}

export interface ResolvedWorkspaceFile {
  absolutePath: string;
  relativePath: string;
  root: string;
  kind: MediaKind;
}

export interface WorkspaceMediaItem {
  path: string;
  kind: MediaKind;
  fileName: string;
  sizeBytes: number;
  modifiedAt: string;
  workspace: string;
}

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".zetta",
  ".next",
  "dist",
  "build",
]);

export function parseWorkspaceDirList(input?: string | readonly string[]): string[] {
  if (typeof input !== "string" && input !== undefined) {
    return input.map((item) => item.trim()).filter(Boolean);
  }
  const raw = input ?? process.env.ZETTA_WORKSPACE_DIRS ?? "";
  if (!raw.trim()) return [];
  const pieces = raw.includes(",") ? raw.split(",") : raw.split(path.delimiter);
  return pieces.map((piece) => piece.trim()).filter(Boolean);
}

/**
 * Resolve configured roots to canonical directories. Explicitly configured
 * missing/invalid roots fail loudly instead of silently widening access.
 */
export async function resolveWorkspaceRoots(
  input?: string | readonly string[],
): Promise<string[]> {
  const configured = parseWorkspaceDirList(input);
  const roots: string[] = [];
  for (const entry of configured) {
    let canonical: string;
    try {
      canonical = await realpath(path.resolve(entry));
      const info = await stat(canonical);
      if (!info.isDirectory()) {
        throw new WorkspaceError(
          "invalid-workspace",
          `Configured workspace is not a directory: ${entry}`,
        );
      }
    } catch (error) {
      if (error instanceof WorkspaceError) throw error;
      throw new WorkspaceError(
        "invalid-workspace",
        `Configured workspace does not exist: ${entry}`,
      );
    }
    if (!roots.includes(canonical)) roots.push(canonical);
  }
  return roots;
}

function isContained(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(`${root}${path.sep}`);
}

export function assertSafeWorkspacePath(relativePath: string): string[] {
  if (typeof relativePath !== "string" || !relativePath.trim()) {
    throw new WorkspaceError("invalid-path", "A relative media path is required.");
  }
  const trimmed = relativePath.trim().replace(/^\.\//, "");
  if (!isSafeRelativeMediaPath(trimmed)) {
    throw new WorkspaceError(
      "unsafe-path",
      "Media paths must be workspace-relative, cannot contain '..', backslashes or absolute roots.",
    );
  }
  return trimmed.split("/");
}

export async function resolveWorkspaceMediaPath(
  relativePath: string,
  roots: readonly string[],
  options: { extensions?: boolean } = {},
): Promise<ResolvedWorkspaceFile> {
  if (roots.length === 0) {
    throw new WorkspaceError(
      "workspace-not-configured",
      "No workspace directories are configured. Set ZETTA_WORKSPACE_DIRS or pass --workspace <dir> before starting the MCP server.",
    );
  }
  const parts = assertSafeWorkspacePath(relativePath);
  const normalized = parts.join("/");
  const kind = mediaKindFromPath(normalized);
  if (!kind) {
    throw new WorkspaceError(
      "not-media",
      `Unsupported media file type: ${normalized}. Use video (mp4/mov/m4v/webm/mkv), image (jpg/png/webp) or audio (mp3/wav/m4a/aac/flac/ogg).`,
    );
  }
  let sawEscape = false;
  for (const root of roots) {
    const rootCanonical = await realpath(root).catch(() => root);
    const candidate = path.join(rootCanonical, ...parts);
    let canonical: string;
    try {
      canonical = await realpath(candidate);
    } catch {
      continue;
    }
    if (!isContained(rootCanonical, canonical)) {
      sawEscape = true;
      continue;
    }
    const info = await stat(canonical);
    if (!info.isFile()) {
      throw new WorkspaceError("not-a-file", `Workspace path is not a regular file: ${normalized}`);
    }
    if (options.extensions !== false && !mediaKindFromPath(canonical)) {
      throw new WorkspaceError("not-media", `Unsupported media file type: ${normalized}`);
    }
    return { absolutePath: canonical, relativePath: normalized, root: rootCanonical, kind };
  }
  if (sawEscape) {
    throw new WorkspaceError(
      "unsafe-path",
      `The path resolves outside the configured workspace roots: ${normalized}`,
    );
  }
  throw new WorkspaceError("not-found", `Media file was not found in any configured workspace: ${normalized}`);
}

export async function listWorkspaceMedia(
  roots: readonly string[],
  options: { limit?: number; maxDepth?: number } = {},
): Promise<WorkspaceMediaItem[]> {
  if (roots.length === 0) {
    throw new WorkspaceError(
      "workspace-not-configured",
      "No workspace directories are configured. Set ZETTA_WORKSPACE_DIRS or pass --workspace <dir> before starting the MCP server.",
    );
  }
  const limit = Math.max(1, Math.min(1000, options.limit ?? 200));
  const maxDepth = Math.max(1, Math.min(12, options.maxDepth ?? 5));
  const results: WorkspaceMediaItem[] = [];
  const visited = new Set<string>();

  async function walk(dir: string, relDir: string, depth: number, root: string) {
    if (results.length >= limit || depth > maxDepth) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (results.length >= limit) return;
      if (entry.name.startsWith(".") && entry.name !== ".") continue;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const canonical = await realpath(full).catch(() => null);
        if (!canonical || !isContained(root, canonical) || visited.has(canonical)) continue;
        visited.add(canonical);
        await walk(canonical, rel, depth + 1, root);
        continue;
      }
      if (!entry.isFile()) continue; // Do not follow file symlinks in bulk listings.
      const kind = mediaKindFromPath(entry.name);
      if (!kind) continue;
      try {
        const canonical = await realpath(full);
        if (!isContained(root, canonical)) continue;
        const info = await stat(canonical);
        if (!info.isFile()) continue;
        results.push({
          path: rel,
          kind,
          fileName: entry.name,
          sizeBytes: info.size,
          modifiedAt: info.mtime.toISOString(),
          workspace: path.basename(root),
        });
      } catch {
        // Skip unreadable entries.
      }
    }
  }

  for (const root of roots) {
    if (results.length >= limit) break;
    const canonical = await realpath(root).catch(() => root);
    visited.add(canonical);
    await walk(canonical, "", 0, canonical);
  }
  return results;
}
