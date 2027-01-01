/**
 * Shared on-disk project store for the host/MCP service.
 *
 * Projects are stored as normalised StudioProject JSON under
 * `.zetta/projects/<id>.json` so the MCP server, host tools and the Studio
 * render pipeline all speak the same project schema and recipe model.
 */

import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  EditingPlan,
  MediaAsset,
  ProjectSummary,
  ValidationIssue,
} from "@/features/editing/contracts";
import {
  applyEditingPlan,
  estimateTimelineDuration,
  getEffectiveTimeline,
  isValidMediaId,
  PROJECT_ID_PATTERN,
  validateProject,
} from "@/features/editing/validation";
import { isStyleId } from "@/features/styles/catalog";
import type { StudioProject } from "@/features/studio/types";
import type { RenderRecord } from "@/features/studio/types";
import { getDataDir } from "@/server/local-processing/paths";
import { coerceRenderProject } from "@/server/local-processing/render/plan";
import { EditingServiceError } from "./errors";
import { importWorkspaceMediaAsset } from "./media";

export function projectsDir(): string {
  return path.join(getDataDir(), "projects");
}

function projectFilePath(id: string): string {
  if (!PROJECT_ID_PATTERN.test(id)) {
    throw new EditingServiceError(
      "invalid-request",
      "Project ids look like p-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.",
    );
  }
  return path.join(projectsDir(), `${id}.json`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function coerceStoredProject(raw: unknown): StudioProject {
  const project = coerceRenderProject(raw);
  if (isRecord(raw) && isRecord(raw.lastRender)) {
    const candidate = raw.lastRender as unknown as RenderRecord;
    if (typeof candidate.id === "string" && typeof candidate.url === "string") {
      project.lastRender = candidate;
    }
  }
  return project;
}

function formatIssues(issues: readonly ValidationIssue[]): string {
  return issues
    .filter((issue) => issue.severity === "error")
    .slice(0, 8)
    .map((issue) => `${issue.path}: ${issue.message}`)
    .join(" ");
}

function assertValid(project: StudioProject, options: { requireMediaPaths?: boolean; requireRenderable?: boolean } = {}) {
  const result = validateProject(project, {
    requireMediaPaths: options.requireMediaPaths ?? true,
    requireRenderable: options.requireRenderable ?? false,
  });
  if (!result.valid) {
    throw new EditingServiceError(
      "invalid-project",
      `Project validation failed. ${formatIssues(result.issues)}`,
    );
  }
}

async function writeProject(project: StudioProject): Promise<void> {
  if (!project.id) throw new EditingServiceError("invalid-project", "Project is missing its id.");
  await mkdir(projectsDir(), { recursive: true });
  const target = projectFilePath(project.id);
  const temp = `${target}.${randomUUID().slice(0, 8)}.tmp`;
  await writeFile(temp, `${JSON.stringify(project, null, 2)}\n`, "utf8");
  await rename(temp, target);
}

function nextMediaId(existing: readonly MediaAsset[]): string {
  let max = 0;
  for (const asset of existing) {
    const match = /^m-(\d+)$/.exec(asset.id);
    if (match) max = Math.max(max, Number.parseInt(match[1], 10));
  }
  let candidate = max + 1;
  const used = new Set(existing.map((asset) => asset.id));
  while (used.has(`m-${candidate}`)) candidate += 1;
  return `m-${candidate}`;
}

export function summarizeProject(project: StudioProject): ProjectSummary {
  const timeline = getEffectiveTimeline(project);
  const media = project.media ?? [];
  const mediaById = new Map(media.map((asset) => [asset.id, asset]));
  const durations: Record<string, number> = {};
  for (const asset of media) {
    if (asset.durationMs && asset.durationMs > 0) durations[asset.id] = asset.durationMs;
  }
  const durationMs = timeline
    ? estimateTimelineDuration(timeline, mediaById, durations).durationMs
    : 0;
  const now = new Date().toISOString();
  return {
    id: project.id ?? "",
    name: project.name,
    styleId: project.styleId,
    createdAt: project.createdAt ?? now,
    updatedAt: project.updatedAt ?? now,
    mediaCount: media.length,
    segmentCount: timeline?.segments.length ?? 0,
    durationMs,
    lastRenderId:
      project.lastRender && typeof project.lastRender.id === "string"
        ? project.lastRender.id
        : null,
  };
}

export interface CreateProjectInput {
  name: string;
  styleId?: StudioProject["styleId"];
  script?: string;
  output?: Partial<StudioProject["output"]>;
  palette?: Partial<StudioProject["palette"]>;
  typography?: Partial<StudioProject["typography"]>;
  recipeParams?: StudioProject["recipeParams"];
  /** Workspace-relative media paths to import immediately. */
  mediaPaths?: string[];
  /** Optional structured plan applied at creation. */
  plan?: EditingPlan;
}

export async function createProject(
  input: CreateProjectInput,
  roots: readonly string[],
): Promise<StudioProject> {
  const now = new Date().toISOString();
  const id = `p-${randomUUID()}`;
  const styleId = input.styleId && isStyleId(input.styleId) ? input.styleId : "billboard";
  let project = coerceRenderProject({
    id,
    name: input.name,
    styleId,
    script: input.script ?? "",
    output: input.output,
    palette: input.palette,
    typography: input.typography,
    recipeParams: input.recipeParams,
    media: [],
    createdAt: now,
    updatedAt: now,
  });
  project.id = id;
  project.createdAt = now;
  project.updatedAt = now;

  if (input.mediaPaths && input.mediaPaths.length > 0) {
    const media: MediaAsset[] = [];
    for (const relativePath of input.mediaPaths.slice(0, 64)) {
      const asset = await importWorkspaceMediaAsset({
        assetId: `m-${media.length + 1}`,
        relativePath,
        roots,
      });
      media.push(asset);
    }
    project.media = media;
  }
  if (input.plan) {
    project = { ...applyEditingPlan(project, input.plan), id, createdAt: now, updatedAt: now };
  }

  assertValid(project, { requireMediaPaths: true });
  await writeProject(project);
  return project;
}

export async function getProject(id: string): Promise<StudioProject> {
  const file = projectFilePath(id);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new EditingServiceError("not-found", `Project ${id} was not found.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new EditingServiceError("invalid-project", `Project ${id} is not valid JSON.`);
  }
  const project = coerceStoredProject(parsed);
  project.id = id;
  return project;
}

export async function listProjects(): Promise<StudioProject[]> {
  await mkdir(projectsDir(), { recursive: true });
  let names: string[];
  try {
    names = await readdir(projectsDir());
  } catch {
    return [];
  }
  const projects: StudioProject[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const id = name.slice(0, -5);
    if (!PROJECT_ID_PATTERN.test(id)) continue;
    try {
      projects.push(await getProject(id));
    } catch {
      // Ignore corrupt or concurrently-removed projects in the listing.
    }
  }
  projects.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  return projects;
}

export async function listProjectSummaries(): Promise<ProjectSummary[]> {
  return (await listProjects()).map(summarizeProject);
}

export async function deleteProject(id: string): Promise<{ id: string; deleted: true }> {
  const file = projectFilePath(id);
  try {
    await rm(file, { force: false });
  } catch (error) {
    throw new EditingServiceError(
      "not-found",
      error instanceof Error && /ENOENT/.test(error.message)
        ? `Project ${id} was not found.`
        : `Could not delete project ${id}.`,
    );
  }
  return { id, deleted: true };
}

export async function addProjectMedia(
  id: string,
  relativePaths: readonly string[],
  roots: readonly string[],
): Promise<StudioProject> {
  if (relativePaths.length === 0) {
    throw new EditingServiceError("invalid-request", "Provide at least one workspace-relative media path.");
  }
  const project = await getProject(id);
  const media = [...(project.media ?? [])];
  if (media.length + relativePaths.length > 64) {
    throw new EditingServiceError("invalid-request", "Projects support up to 64 media assets.");
  }
  for (const relativePath of relativePaths) {
    const asset = await importWorkspaceMediaAsset({
      assetId: nextMediaId(media),
      relativePath,
      roots,
    });
    media.push(asset);
  }
  project.media = media;
  project.updatedAt = new Date().toISOString();
  assertValid(project, { requireMediaPaths: true });
  await writeProject(project);
  return project;
}

export async function applyProjectPlan(id: string, plan: EditingPlan): Promise<StudioProject> {
  const project = await getProject(id);
  const next = applyEditingPlan(project, plan);
  next.id = id;
  next.updatedAt = new Date().toISOString();
  next.createdAt = project.createdAt ?? project.updatedAt;
  // A plan may add new media references only to already imported assets.
  const validation = validateProject(next, {
    requireMediaPaths: true,
    requireRenderable: false,
  });
  if (!validation.valid) {
    throw new EditingServiceError(
      "invalid-plan",
      `The editing plan does not fit this project. ${formatIssues(validation.issues)}`,
    );
  }
  await writeProject(next);
  return next;
}

export async function updateProject(
  id: string,
  input: { name?: string; phraseMode?: "auto" | "manual"; plan?: EditingPlan },
): Promise<StudioProject> {
  const project = await getProject(id);
  let next = project;
  if (input.name !== undefined) {
    const name = input.name.replace(/\s+/g, " ").trim();
    if (!name) {
      throw new EditingServiceError("invalid-request", "Project name cannot be empty.");
    }
    next = { ...next, name: name.slice(0, 64) };
  }
  if (input.phraseMode === "auto" || input.phraseMode === "manual") {
    next = { ...next, phraseMode: input.phraseMode };
  }
  if (input.plan) {
    next = applyEditingPlan(next, input.plan);
  }
  next.id = id;
  next.createdAt = project.createdAt ?? project.updatedAt;
  next.updatedAt = new Date().toISOString();
  const validation = validateProject(next, {
    requireMediaPaths: true,
    requireRenderable: false,
  });
  if (!validation.valid) {
    throw new EditingServiceError(
      "invalid-plan",
      `The project update is invalid. ${formatIssues(validation.issues)}`,
    );
  }
  await writeProject(next);
  return next;
}

export async function validateProjectPlan(
  id: string,
  plan: EditingPlan | undefined,
): Promise<{ valid: boolean; issues: ValidationIssue[]; project?: StudioProject }> {
  let project = await getProject(id);
  if (plan) project = applyEditingPlan(project, plan);
  const validation = validateProject(project, {
    requireMediaPaths: true,
    requireRenderable: true,
  });
  return {
    valid: validation.valid,
    issues: validation.issues,
    ...(validation.valid ? { project } : {}),
  };
}

export async function validateProjectById(
  id: string,
  options: { requireRenderable?: boolean } = {},
): Promise<{ valid: boolean; issues: ValidationIssue[]; project: StudioProject }> {
  const project = await getProject(id);
  const validation = validateProject(project, {
    requireMediaPaths: true,
    requireRenderable: options.requireRenderable ?? false,
  });
  return { valid: validation.valid, issues: validation.issues, project };
}

export async function setProjectTranscript(
  id: string,
  transcript: StudioProject["transcript"],
  fileName?: string,
): Promise<StudioProject> {
  const project = await getProject(id);
  const coerced = coerceRenderProject({ transcript });
  project.transcript = coerced.transcript;
  project.transcriptSource = coerced.transcript
    ? {
        key: `workspace:${fileName ?? "workspace-audio"}`,
        fileName: fileName ?? "workspace-audio",
      }
    : null;
  project.updatedAt = new Date().toISOString();
  await writeProject(project);
  return project;
}

export async function recordProjectRender(id: string, record: RenderRecord): Promise<StudioProject> {
  const project = await getProject(id);
  project.lastRender = record;
  project.updatedAt = new Date().toISOString();
  await writeProject(project);
  return project;
}

export function validationMessage(issues: readonly ValidationIssue[]): string {
  return formatIssues(issues);
}

export { isValidMediaId };
