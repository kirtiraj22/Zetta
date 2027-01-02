/**
 * Zetta MCP server (official @modelcontextprotocol/sdk).
 *
 * Exposes the real local editing service to MCP clients:
 * workspace media discovery + FFmpeg inspection/frames/scenes, local Whisper
 * transcription, shared projects, structured editing plans, creative recipe
 * application and asynchronous local FFmpeg renders. Every tool executes real
 * work through the same engine and validators used by the Studio API.
 */

import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type {
  EditingPlan,
  GraphicKind,
  MediaAsset,
} from "@/features/editing/contracts";
import type { StyleId } from "@/features/studio/types";
import {
  GRAPHIC_KINDS,
  MAX_AUDIO_LAYERS,
  MAX_CAPTIONS,
  MAX_GRAPHICS,
  MAX_MEDIA_ASSETS,
  MAX_SEGMENTS,
  MAX_TITLES,
  TRANSITION_TYPES,
} from "@/features/editing/validation";
import {
  getStyleDefaults,
  getStyleManifest,
  isStyleId,
  STYLE_IDS,
} from "@/features/styles/catalog";
import { getTranscriptionRuntimeStatus } from "@/server/local-processing/runtime";
import { EditingServiceError } from "./errors";
import {
  detectWorkspaceScenes,
  extractWorkspaceFrames,
  inspectWorkspaceMedia,
  transcribeWorkspaceMedia,
} from "./media";
import {
  addProjectMedia,
  applyProjectPlan,
  createProject,
  deleteProject,
  getProject,
  listProjectSummaries,
  setProjectTranscript,
  summarizeProject,
  updateProject,
  validateProjectById,
  validateProjectPlan,
} from "./projects";
import { RenderJobManager } from "./render-jobs";
import { WorkspaceError } from "./workspace";
import { listWorkspaceMedia } from "./workspace";

const RECIPE_IDS = [
  "billboard",
  "eclipse",
  "layercut",
  "afterglow",
  "gridlock",
  "documentary",
  "newsprint",
  "sketchbook",
  "cinematic",
  "retro",
  "explainer",
  "minimal",
] as const;

const recipeSchema = z.enum(RECIPE_IDS);
const idSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/, "Use short letters, digits, dashes or underscores");
const projectIdSchema = z.string().regex(/^p-[a-z0-9-]{6,64}$/, "Expected a project id like p-...");
const jobIdSchema = z.string().regex(/^job-[a-z0-9-]{6,64}$/, "Expected a job id like job-...");
const hexSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a #rrggbb colour");
const transitionSchema = z.enum([
  "cut",
  "fade",
  "dip-black",
  "slide-left",
  "slide-up",
  "zoom",
  "flash",
  "wipe",
]);
const graphicKindSchema = z.enum(["lower-third", "stat-card", "callout", "checklist", "chapter"]);

const recipeParamsSchema = z.object({
  intensity: z.number().min(0.5).max(1.5).optional(),
});

const palettePatchSchema = z.object({
  presetId: z.string().max(32).optional(),
  background: hexSchema.optional(),
  foreground: hexSchema.optional(),
  accent: hexSchema.optional(),
});

const typographyPatchSchema = z.object({
  fontId: z.enum(["anton", "archivo", "serif"]).optional(),
  uppercase: z.boolean().optional(),
  scale: z.number().min(0.8).max(1.2).optional(),
});

const outputPatchSchema = z.object({
  aspect: z.enum(["9:16", "4:5", "1:1", "16:9"]).optional(),
  resolution: z.enum(["1080p", "720p"]).optional(),
  fps: z.union([z.literal(30), z.literal(60)]).optional(),
  container: z.literal("mp4").optional(),
});

const segmentSchema = z.object({
  id: idSchema.optional(),
  mediaId: idSchema,
  sourceStartMs: z.number().min(0).optional(),
  sourceEndMs: z.number().min(0).optional(),
  durationMs: z.number().min(100).max(600_000).optional(),
  transition: transitionSchema.optional(),
  transitionDurationMs: z.number().min(80).max(3000).optional(),
  fit: z.enum(["cover", "contain"]).optional(),
  volume: z.number().min(0).max(2).optional(),
  label: z.string().max(80).optional(),
});

const audioLayerSchema = z.object({
  id: idSchema.optional(),
  mediaId: idSchema,
  startMs: z.number().min(0),
  endMs: z.number().min(0).optional(),
  sourceStartMs: z.number().min(0).optional(),
  volume: z.number().min(0).max(2).optional(),
  fadeInMs: z.number().min(0).max(10_000).optional(),
  fadeOutMs: z.number().min(0).max(10_000).optional(),
  loop: z.boolean().optional(),
});

const captionSchema = z.object({
  id: z.string().max(64).optional(),
  text: z.string().min(1).max(240),
  startMs: z.number().min(0),
  endMs: z.number().min(0),
  emphasis: z.array(z.string().max(40)).max(4).optional(),
});

const titleSchema = z.object({
  id: z.string().max(64).optional(),
  text: z.string().min(1).max(180),
  startMs: z.number().min(0),
  endMs: z.number().min(0),
  kicker: z.string().max(80).optional(),
  position: z.enum(["center", "lower", "upper", "full"]).optional(),
});

const graphicSchema = z.object({
  id: z.string().max(64).optional(),
  kind: graphicKindSchema,
  text: z.string().min(1).max(160),
  subtitle: z.string().max(120).optional(),
  value: z.string().max(40).optional(),
  items: z.array(z.string().max(120)).max(6).optional(),
  startMs: z.number().min(0),
  endMs: z.number().min(0),
});

const timelinePatchSchema = z.object({
  segments: z.array(segmentSchema).max(MAX_SEGMENTS).optional(),
  audio: z.array(audioLayerSchema).max(MAX_AUDIO_LAYERS).optional(),
  captions: z.array(captionSchema).max(MAX_CAPTIONS).optional(),
  titles: z.array(titleSchema).max(MAX_TITLES).optional(),
  graphics: z.array(graphicSchema).max(MAX_GRAPHICS).optional(),
  soundBed: z.boolean().optional(),
});

const autoReelSchema = z.object({
  enabled: z.boolean().optional(),
  brief: z.string().max(600).optional(),
  mainMediaId: z.string().max(64).optional(),
  musicMediaId: z.string().max(64).optional(),
  supportingMediaIds: z.array(z.string().max(64)).max(24).optional(),
});

const editingPlanSchema = z.object({
  recipe: recipeSchema.optional(),
  recipeParams: recipeParamsSchema.optional(),
  output: outputPatchSchema.optional(),
  palette: palettePatchSchema.optional(),
  typography: typographyPatchSchema.optional(),
  script: z.string().max(1200).optional(),
  timeline: timelinePatchSchema.optional(),
  segments: z.array(segmentSchema).max(MAX_SEGMENTS).optional(),
  audio: z.array(audioLayerSchema).max(MAX_AUDIO_LAYERS).optional(),
  captions: z.array(captionSchema).max(MAX_CAPTIONS).optional(),
  titles: z.array(titleSchema).max(MAX_TITLES).optional(),
  graphics: z.array(graphicSchema).max(MAX_GRAPHICS).optional(),
  soundBed: z.boolean().optional(),
  autoReel: autoReelSchema.optional(),
});

const transcriptSchema = z.object({
  language: z.string().max(24).optional(),
  model: z.string().max(80).optional(),
  segments: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        text: z.string().max(500),
        startMs: z.number().min(0),
        endMs: z.number().min(0),
        words: z
          .array(
            z.object({
              text: z.string().max(80),
              startMs: z.number().min(0),
              endMs: z.number().min(0),
            }),
          )
          .optional(),
      }),
    )
    .min(1),
});

type ToolContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

interface ToolResult {
  [key: string]: unknown;
  content: ToolContent[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
}

function ok(data: unknown, extraContent: ToolContent[] = []): ToolResult {
  const text = JSON.stringify(data, null, 2);
  const result: ToolResult = {
    content: [{ type: "text", text }, ...extraContent],
  };
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const record: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (value !== undefined) record[key] = value;
    }
    result.structuredContent = record;
  }
  return result;
}

function toolError(error: unknown): ToolResult {
  let code = "internal-error";
  let message = "The local editing service failed unexpectedly.";
  if (error instanceof EditingServiceError) {
    code = error.code;
    message = error.message;
  } else if (error instanceof WorkspaceError) {
    code = error.code;
    message = error.message;
  } else if (error instanceof Error) {
    if (error.name === "ZodError") code = "invalid-request";
    message = error.message;
  }
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: { code, message } }, null, 2) }],
    structuredContent: { error: { code, message } },
  };
}

async function handle<T>(fn: () => Promise<T> | T): Promise<ToolResult> {
  try {
    return ok(await fn());
  } catch (error) {
    return toolError(error);
  }
}

function asEditingPlan(plan: z.infer<typeof editingPlanSchema>): EditingPlan {
  return plan as unknown as EditingPlan;
}

function recipePayload() {
  return STYLE_IDS.map((id) => {
    const manifest = getStyleManifest(id);
    const defaults = getStyleDefaults(id);
    return { ...manifest, defaults };
  });
}

function capabilitiesPayload(roots: readonly string[]) {
  const runtime = getTranscriptionRuntimeStatus();
  const ffmpeg = runtime.ffmpeg;
  return {
    name: "zetta-studio",
    version: "0.4.0",
    description:
      "Local-first AI video editing: multi-source timelines, 12 versioned recipes, FFmpeg analysis, optional local Whisper and real local MP4 renders.",
    recipes: STYLE_IDS.map((id) => {
      const manifest = getStyleManifest(id);
      return { id: manifest.id, name: manifest.name, version: manifest.version };
    }),
    transports: ["stdio"],
    workspace: {
      configured: roots.length > 0,
      rootCount: roots.length,
      names: roots.map((root) => root.split(/[\\/]/).pop() ?? root),
    },
    localRuntime: {
      ffmpeg: { available: ffmpeg.available, source: ffmpeg.source },
      whisper: {
        ready: runtime.ready,
        language: runtime.whisper.language,
        model: runtime.whisper.model.id,
        issues: runtime.issues.map((issue) => issue.message),
      },
    },
    limits: {
      maxMediaAssets: MAX_MEDIA_ASSETS,
      maxSegments: MAX_SEGMENTS,
      maxAudioLayers: MAX_AUDIO_LAYERS,
      maxCaptions: MAX_CAPTIONS,
      maxTitles: MAX_TITLES,
      maxGraphics: MAX_GRAPHICS,
      maxDurationMs: 600_000,
    },
    supportedTransitions: [...TRANSITION_TYPES],
    graphicKinds: [...GRAPHIC_KINDS],
  };
}

export interface CreateZettaMcpServerOptions {
  roots: readonly string[];
  /** Optional explicit FFmpeg path override (mainly for tests). */
  ffmpegPath?: string;
  fontsDir?: string;
}

export function createZettaEditingMcpServer(
  options: CreateZettaMcpServerOptions,
): McpServer {
  const roots = [...options.roots];
  const jobs = new RenderJobManager({
    roots,
    ffmpegPath: options.ffmpegPath,
    fontsDir: options.fontsDir,
  });
  const server = new McpServer(
    { name: "zetta-studio", version: "0.4.0" },
    {
      instructions:
        "Zetta is a local-first video creation studio. Discover local media with media_list/media_inspect, create a project, apply recipes and structured editing plans, validate, start a local FFmpeg render, poll render_status and retrieve the finished MP4 with render_get. Workspace paths are relative to explicitly configured workspace directories. Never invent media paths; inspect first.",
    },
  );

  /* ----------------------------- Resources ----------------------------- */

  server.registerResource(
    "capabilities",
    "zetta://capabilities",
    {
      title: "Zetta capabilities",
      description: "Runtime capabilities, recipes, limits and workspace configuration.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(capabilitiesPayload(roots), null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    "recipes",
    "zetta://recipes",
    {
      title: "Zetta creative recipes",
      description: "All 12 live recipes with defaults, treatment metadata, highlights and planning caps.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify(recipePayload(), null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    "projects",
    "zetta://projects",
    {
      title: "Zetta projects",
      description: "All stored project summaries.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify({ projects: await listProjectSummaries() }, null, 2),
        },
      ],
    }),
  );

  server.registerResource(
    "project",
    new ResourceTemplate("zetta://projects/{projectId}", {
      list: async () => {
        const summaries = await listProjectSummaries();
        return {
          resources: summaries.map((summary) => ({
            name: summary.name,
            uri: `zetta://projects/${summary.id}`,
            mimeType: "application/json",
            description: `${summary.styleId} · ${summary.segmentCount} segments · ${summary.durationMs} ms`,
          })),
        };
      },
    }),
    {
      title: "Zetta project",
      description: "A stored StudioProject as JSON (media, timeline, recipe controls).",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const projectId = String(variables.projectId ?? "");
      const project = await getProject(projectId);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(project, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    "render",
    new ResourceTemplate("zetta://renders/{jobId}", {
      list: async () => ({
        resources: jobs.listRenders().map((job) => ({
          name: `Render ${job.id}`,
          uri: `zetta://renders/${job.id}`,
          mimeType: "application/json",
          description: `${job.projectId} · ${job.status} · ${Math.round(job.progress * 100)}%`,
        })),
      }),
    }),
    {
      title: "Zetta render job",
      description: "Render job status, progress and output metadata.",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const jobId = String(variables.jobId ?? "");
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(jobs.getRenderStatus(jobId), null, 2),
          },
        ],
      };
    },
  );

  /* ------------------------------ Prompts ------------------------------ */

  server.registerPrompt(
    "script-to-short",
    {
      title: "Script to short",
      description: "Turn an idea or script into a complete Zetta short and render it locally.",
      argsSchema: {
        idea: z.string().describe("The topic, script or creative brief."),
        recipe: z.string().optional().describe("Optional recipe id, e.g. documentary or retro."),
      },
    },
    ({ idea, recipe }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              "Create a short video in Zetta using the real local tools.",
              recipe ? `Preferred recipe: ${recipe}.` : "Choose the recipe that best fits the idea.",
              `Idea / script:\n${idea}`,
              "",
              "Workflow: inspect available workspace media with media_list/media_inspect if footage is relevant; call project_create with a short name, recipe and mediaPaths; use plan_apply to add ordered segments (trim/video ranges or image durations), transitions, captions, titles, graphics and audio layers; call plan_validate; then render_start, poll render_status until terminal and return the finished render_get result (local output path and MP4 metadata). Do not invent media paths or claim a render finished before render_status says succeeded.",
            ].join("\n"),
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    "edit-from-media",
    {
      title: "Edit from workspace media",
      description: "Plan and render a short from existing workspace footage.",
      argsSchema: {
        projectId: z.string().describe("Existing Zetta project id."),
        brief: z.string().optional().describe("Optional creative direction."),
      },
    },
    async ({ projectId, brief }) => {
      let context = "";
      try {
        const project = await getProject(projectId);
        context = JSON.stringify(
          { project, summary: summarizeProject(project) },
          null,
          2,
        );
      } catch (error) {
        context = `Project could not be loaded: ${error instanceof Error ? error.message : String(error)}`;
      }
      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                "Audit and improve this Zetta project, then render it locally.",
                brief ? `Creative direction: ${brief}` : "",
                "Inspect media metadata/frames/scenes/transcripts where useful, keep every media reference valid, validate the plan and start a real local render. Report the actual MP4 path and render metadata only after the job succeeds.",
                "",
                "Current project snapshot:",
                context,
              ]
                .filter(Boolean)
                .join("\n"),
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "improve-captions",
    {
      title: "Improve captions and titles",
      description: "Rewrite a project's captions, titles and graphics for clarity and pacing.",
      argsSchema: {
        projectId: z.string().describe("Existing Zetta project id."),
      },
    },
    async ({ projectId }) => {
      let projectJson = "";
      try {
        const project = await getProject(projectId);
        projectJson = JSON.stringify(project, null, 2);
      } catch (error) {
        projectJson = `Could not load project: ${error instanceof Error ? error.message : String(error)}`;
      }
      return {
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                "Help me improve the captions, titles and callouts of this Zetta project.",
                "Keep captions inside the real timeline duration, use concise phrasing, mark one key emphasis token per caption and return a concrete editing plan. Apply it with plan_apply, validate with plan_validate, then optionally render_start.",
                "",
                "Project:",
                projectJson,
              ].join("\n"),
            },
          },
        ],
      };
    },
  );

  /* ------------------------------- Tools ------------------------------- */

  server.registerTool(
    "capabilities_get",
    {
      title: "Get Zetta capabilities",
      description:
        "Return supported recipes, transitions, limits, workspace status and local FFmpeg/Whisper readiness.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () => handle(() => capabilitiesPayload(roots)),
  );

  server.registerTool(
    "recipe_list",
    {
      title: "List creative recipes",
      description:
        "List all 12 live recipes with manifests, treatment metadata, defaults and planning caps.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () => handle(() => ({ recipes: recipePayload() })),
  );

  server.registerTool(
    "recipe_get",
    {
      title: "Get one recipe",
      description: "Return one recipe manifest plus its default typography, palette and output settings.",
      inputSchema: z.object({ recipe: recipeSchema }),
      annotations: { readOnlyHint: true },
    },
    async ({ recipe }) =>
      handle(() => ({
        recipe: getStyleManifest(recipe),
        defaults: getStyleDefaults(recipe),
      })),
  );

  server.registerTool(
    "recipe_apply",
    {
      title: "Apply a creative recipe",
      description:
        "Apply one of the 12 recipes and optional recipe parameters (camera/sound intensity) to a stored project. Saves immediately after validation.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        recipe: recipeSchema,
        recipeParams: recipeParamsSchema.optional(),
      }),
    },
    async ({ projectId, recipe, recipeParams }) =>
      handle(async () => {
        const project = await applyProjectPlan(projectId, {
          recipe,
          ...(recipeParams ? { recipeParams } : {}),
        });
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "media_list",
    {
      title: "List workspace media",
      description:
        "List supported video, image and audio files inside the explicitly configured workspace directories. Paths are relative to workspace roots.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(1000).optional(),
        maxDepth: z.number().int().min(1).max(12).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ limit, maxDepth }) =>
      handle(async () => {
        const items = await listWorkspaceMedia(roots, { limit, maxDepth });
        return {
          workspaceConfigured: roots.length > 0,
          roots: roots.map((root) => root.split(/[\\/]/).pop() ?? root),
          count: items.length,
          items,
        };
      }),
  );

  server.registerTool(
    "media_inspect",
    {
      title: "Inspect workspace media",
      description:
        "Inspect one workspace file with local FFmpeg: kind, size, dimensions, duration, frame rate, codecs and audio presence.",
      inputSchema: z.object({ path: z.string().min(1).max(360) }),
      annotations: { readOnlyHint: true },
    },
    async ({ path }) => handle(() => inspectWorkspaceMedia({ relativePath: path, roots })),
  );

  server.registerTool(
    "media_frames",
    {
      title: "Extract representative frames",
      description:
        "Extract representative JPEG frames from a workspace video or image with FFmpeg. Returns inline image content plus timing metadata.",
      inputSchema: z.object({
        path: z.string().min(1).max(360),
        count: z.number().int().min(1).max(8).optional(),
        timesMs: z.array(z.number().min(0)).max(8).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ path, count, timesMs }) => {
      try {
        const result = await extractWorkspaceFrames({
          relativePath: path,
          roots,
          count: count ?? 3,
          timesMs,
        });
        const meta = {
          path: result.path,
          kind: result.kind,
          durationMs: result.durationMs,
          frames: result.frames.map((frame) => ({
            atMs: frame.atMs,
            mimeType: frame.mimeType,
            width: frame.width,
            height: frame.height,
          })),
        };
        return {
          content: [
            { type: "text" as const, text: JSON.stringify(meta, null, 2) },
            ...result.frames.map((frame) => ({
              type: "image" as const,
              data: frame.dataBase64,
              mimeType: frame.mimeType,
            })),
          ],
          structuredContent: meta,
        };
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "media_scenes",
    {
      title: "Detect scene boundaries",
      description:
        "Run FFmpeg scene-change detection on a workspace video and return cut timestamps in milliseconds.",
      inputSchema: z.object({
        path: z.string().min(1).max(360),
        threshold: z.number().min(0.05).max(0.95).optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ path, threshold }) =>
      handle(() =>
        detectWorkspaceScenes({ relativePath: path, roots, threshold: threshold ?? 0.35 }),
      ),
  );

  server.registerTool(
    "media_transcribe",
    {
      title: "Transcribe workspace media locally",
      description:
        "Transcribe audio or video using the optional local whisper.cpp CPU runtime (FFmpeg extraction -> whisper-cli). No network and no fake transcript.",
      inputSchema: z.object({ path: z.string().min(1).max(360) }),
    },
    async ({ path }) => handle(() => transcribeWorkspaceMedia({ relativePath: path, roots })),
  );

  server.registerTool(
    "project_create",
    {
      title: "Create project",
      description:
        "Create and save a project with an optional recipe, mediaPaths to import from the workspace, output controls and an initial editing plan.",
      inputSchema: z.object({
        name: z.string().min(1).max(64),
        recipe: recipeSchema.optional(),
        script: z.string().max(1200).optional(),
        output: outputPatchSchema.optional(),
        palette: palettePatchSchema.optional(),
        typography: typographyPatchSchema.optional(),
        recipeParams: recipeParamsSchema.optional(),
        mediaPaths: z.array(z.string().min(1).max(360)).max(MAX_MEDIA_ASSETS).optional(),
        plan: editingPlanSchema.optional(),
      }),
    },
    async ({ name, recipe, script, output, palette, typography, recipeParams, mediaPaths, plan }) =>
      handle(async () => {
        const project = await createProject(
          {
            name,
            ...(recipe ? { styleId: recipe as StyleId } : {}),
            ...(script !== undefined ? { script } : {}),
            ...(output ? { output } : {}),
            ...(palette ? { palette: palette as never } : {}),
            ...(typography ? { typography: typography as never } : {}),
            ...(recipeParams ? { recipeParams } : {}),
            ...(mediaPaths ? { mediaPaths } : {}),
            ...(plan ? { plan: asEditingPlan(plan) } : {}),
          },
          roots,
        );
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "project_list",
    {
      title: "List projects",
      description: "List stored Zetta projects as summaries (duration, recipe, media and segment counts).",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () => handle(async () => ({ projects: await listProjectSummaries() })),
  );

  server.registerTool(
    "project_get",
    {
      title: "Get project",
      description: "Load a stored project with its media library, timeline, recipe controls and last render.",
      inputSchema: z.object({ projectId: projectIdSchema }),
      annotations: { readOnlyHint: true },
    },
    async ({ projectId }) =>
      handle(async () => {
        const project = await getProject(projectId);
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "project_delete",
    {
      title: "Delete project",
      description: "Delete a stored project JSON file. Rendered MP4 files in the render library are left untouched.",
      inputSchema: z.object({ projectId: projectIdSchema }),
      annotations: { destructiveHint: true },
    },
    async ({ projectId }) => handle(() => deleteProject(projectId)),
  );

  server.registerTool(
    "project_add_media",
    {
      title: "Import workspace media into project",
      description:
        "Resolve workspace-relative video/image/audio files safely, probe them with FFmpeg and attach them to an existing project with generated media ids.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        paths: z.array(z.string().min(1).max(360)).min(1).max(MAX_MEDIA_ASSETS),
      }),
    },
    async ({ projectId, paths }) =>
      handle(async () => {
        const project = await addProjectMedia(projectId, paths, roots);
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "project_update",
    {
      title: "Update creative controls",
      description:
        "Modify a project's name, script, palette, typography, output aspect/resolution/fps, recipe intensity or manual phrase mode. Use plan_apply for timeline elements and recipe_apply for the full style defaults.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        name: z.string().min(1).max(64).optional(),
        script: z.string().max(1200).optional(),
        palette: palettePatchSchema.optional(),
        typography: typographyPatchSchema.optional(),
        output: outputPatchSchema.optional(),
        recipeParams: recipeParamsSchema.optional(),
        phraseMode: z.enum(["auto", "manual"]).optional(),
        autoReel: autoReelSchema.optional(),
      }),
    },
    async ({ projectId, name, script, palette, typography, output, recipeParams, phraseMode, autoReel }) =>
      handle(async () => {
        const plan: EditingPlan = {
          ...(script !== undefined ? { script } : {}),
          ...(palette ? { palette: palette as never } : {}),
          ...(typography ? { typography: typography as never } : {}),
          ...(output ? { output } : {}),
          ...(recipeParams ? { recipeParams } : {}),
          ...(autoReel ? { autoReel } : {}),
        };
        const project = await updateProject(projectId, {
          ...(name !== undefined ? { name } : {}),
          ...(phraseMode ? { phraseMode } : {}),
          ...(Object.keys(plan).length > 0 ? { plan } : {}),
        });
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "project_set_transcript",
    {
      title: "Attach transcript",
      description:
        "Attach a word-timed transcript (for example from media_transcribe) to a project so auto phrase planning can use it.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        transcript: transcriptSchema,
        fileName: z.string().max(180).optional(),
      }),
    },
    async ({ projectId, transcript, fileName }) =>
      handle(async () => {
        const project = await setProjectTranscript(
          projectId,
          transcript as unknown as NonNullable<Awaited<ReturnType<typeof getProject>>["transcript"]>,
          fileName,
        );
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "project_validate",
    {
      title: "Validate project",
      description:
        "Validate a stored project's media references, timeline ranges, overlays, audio layers and workspace-safe paths with the shared validator.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        requireRenderable: z.boolean().optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ projectId, requireRenderable }) =>
      handle(async () => {
        const result = await validateProjectById(projectId, {
          requireRenderable: requireRenderable ?? false,
        });
        return {
          valid: result.valid,
          issues: result.issues,
          summary: summarizeProject(result.project),
        };
      }),
  );

  server.registerTool(
    "plan_validate",
    {
      title: "Validate an editing plan",
      description:
        "Dry-run an editing plan against a project without saving: recipe, typography, palette, output, script, segments/transitions, captions, titles, graphics and audio layers.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        plan: editingPlanSchema.optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ projectId, plan }) =>
      handle(async () => {
        const result = await validateProjectPlan(projectId, plan ? asEditingPlan(plan) : undefined);
        return {
          valid: result.valid,
          issues: result.issues,
          ...(result.project ? { summary: summarizeProject(result.project), project: result.project } : {}),
        };
      }),
  );

  server.registerTool(
    "plan_apply",
    {
      title: "Apply an editing plan",
      description:
        "Apply and save a structured partial editing plan: recipe + parameters, palette/typography/output, script, ordered media segments with trim ranges and transitions, captions, titles, graphics, audio layers, sound-bed toggle and optional Auto Reel config (enabled, brief, mainMediaId, musicMediaId, supportingMediaIds). Rejects plans that fail shared validation.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        plan: editingPlanSchema,
      }),
    },
    async ({ projectId, plan }) =>
      handle(async () => {
        const project = await applyProjectPlan(projectId, asEditingPlan(plan));
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "segments_set",
    {
      title: "Set timeline segments",
      description:
        "Replace the project's ordered timeline segments (video/image references, trim ranges, still durations, fit, source volume and per-segment transitions).",
      inputSchema: z.object({
        projectId: projectIdSchema,
        segments: z.array(segmentSchema).max(MAX_SEGMENTS),
      }),
    },
    async ({ projectId, segments }) =>
      handle(async () => {
        const project = await applyProjectPlan(projectId, {
          segments: segments as unknown as EditingPlan["segments"],
        });
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "captions_set",
    {
      title: "Set captions",
      description: "Replace timed captions (startMs/endMs/text/emphasis) burned into the render using the active recipe's caption style.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        captions: z.array(captionSchema).max(MAX_CAPTIONS),
      }),
    },
    async ({ projectId, captions }) =>
      handle(async () => {
        const project = await applyProjectPlan(projectId, {
          captions: captions as unknown as EditingPlan["captions"],
        });
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "titles_set",
    {
      title: "Set titles",
      description: "Replace structured title cards (kicker, text, position, timing).",
      inputSchema: z.object({
        projectId: projectIdSchema,
        titles: z.array(titleSchema).max(MAX_TITLES),
      }),
    },
    async ({ projectId, titles }) =>
      handle(async () => {
        const project = await applyProjectPlan(projectId, {
          titles: titles as unknown as EditingPlan["titles"],
        });
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "graphics_set",
    {
      title: "Set graphics",
      description: "Replace motion-graphics cards: lower-thirds, stat cards, callouts, checklists and chapters with real timing.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        graphics: z.array(graphicSchema).max(MAX_GRAPHICS),
      }),
    },
    async ({ projectId, graphics }) =>
      handle(async () => {
        const project = await applyProjectPlan(projectId, {
          graphics: graphics as unknown as EditingPlan["graphics"],
        });
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "audio_layers_set",
    {
      title: "Set audio layers",
      description: "Replace external music/voiceover layers placed on the edited output clock with trim, fades, volume and optional looping.",
      inputSchema: z.object({
        projectId: projectIdSchema,
        audio: z.array(audioLayerSchema).max(MAX_AUDIO_LAYERS),
      }),
    },
    async ({ projectId, audio }) =>
      handle(async () => {
        const project = await applyProjectPlan(projectId, {
          audio: audio as unknown as EditingPlan["audio"],
        });
        return { project, summary: summarizeProject(project) };
      }),
  );

  server.registerTool(
    "render_start",
    {
      title: "Start local render",
      description:
        "Start a real asynchronous local FFmpeg render of a stored project (the shared Auto Reel engine runs when project.autoReel.enabled is true, otherwise the timeline composition engine). Returns a job id immediately; poll render_status or call render_wait/render_get.",
      inputSchema: z.object({ projectId: projectIdSchema }),
    },
    async ({ projectId }) => handle(() => jobs.startRender(projectId)),
  );

  server.registerTool(
    "render_status",
    {
      title: "Render job status",
      description:
        "Get a render job's status, progress, current stage, recent events, error or finished render metadata/output path.",
      inputSchema: z.object({ jobId: jobIdSchema }),
      annotations: { readOnlyHint: true },
    },
    async ({ jobId }) => handle(() => jobs.getRenderStatus(jobId)),
  );

  server.registerTool(
    "render_wait",
    {
      title: "Wait for render",
      description:
        "Wait for a render job to reach a terminal state (succeeded, failed or cancelled) and return its final status.",
      inputSchema: z.object({
        jobId: jobIdSchema,
        timeoutMs: z.number().int().min(1000).max(600_000).optional(),
      }),
    },
    async ({ jobId, timeoutMs }) => handle(() => jobs.waitForRender(jobId, timeoutMs ?? 600_000)),
  );

  server.registerTool(
    "render_cancel",
    {
      title: "Cancel render",
      description: "Cancel a queued or running local render via its AbortSignal. Terminal jobs are returned unchanged.",
      inputSchema: z.object({ jobId: jobIdSchema }),
    },
    async ({ jobId }) => handle(() => jobs.cancelRender(jobId)),
  );

  server.registerTool(
    "render_list",
    {
      title: "List render jobs",
      description: "List render jobs for this server process, optionally filtered by project id.",
      inputSchema: z.object({ projectId: projectIdSchema.optional() }),
      annotations: { readOnlyHint: true },
    },
    async ({ projectId }) => handle(() => ({ jobs: jobs.listRenders(projectId) })),
  );

  server.registerTool(
    "render_get",
    {
      title: "Get finished render",
      description:
        "Retrieve a completed render's record, local MP4 outputPath and Studio library URL. Fails while the job is still running or if it did not succeed.",
      inputSchema: z.object({ jobId: jobIdSchema }),
      annotations: { readOnlyHint: true },
    },
    async ({ jobId }) =>
      handle(() => {
        const result = jobs.getRender(jobId);
        return {
          job: result.job,
          outputPath: result.outputPath,
          url: result.record?.url ?? null,
          record: result.record,
        };
      }),
  );

  return server;
}

export function isKnownRecipe(value: string): value is StyleId {
  return isStyleId(value) && (STYLE_IDS as readonly string[]).includes(value);
}

export type { MediaAsset, GraphicKind };
