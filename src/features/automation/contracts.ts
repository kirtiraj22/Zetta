/**
 * Automation contracts — the shared vocabulary for a future MCP server and
 * other agent workflows. Type-only: no MCP endpoint or transport is wired in
 * this foundation build.
 *
 * Design rule: the Studio and the MCP server call the same project operations.
 * A command is applied to a `StudioProject` and persisted by the same store,
 * so agents cannot drift from what a person can do in the UI.
 */

import type {
  OutputSettings,
  PalettePresetId,
  PaletteSettings,
  StudioProject,
  TypographySettings,
} from "@/features/studio/types";

/** Every mutation an agent (or the Studio) may ask the project core to perform. */
export type ProjectCommand =
  | { type: "project.rename"; name: string }
  | { type: "project.reset" }
  | { type: "typography.update"; patch: Partial<TypographySettings> }
  | { type: "palette.applyPreset"; presetId: PalettePresetId }
  | { type: "palette.update"; patch: Partial<Omit<PaletteSettings, "presetId">> }
  | { type: "output.update"; patch: Partial<OutputSettings> }
  | { type: "overlay.set"; enabled: boolean };

export interface ProjectCommandError {
  code: "invalid-command" | "out-of-range" | "unsupported" | "persistence-failed";
  message: string;
}

export type ProjectCommandResult =
  | { ok: true; project: StudioProject }
  | { ok: false; error: ProjectCommandError };

/** Tool names the planned local MCP server will expose (not live yet). */
export type PlannedMcpTool =
  | "project.get"
  | "project.apply"
  | "project.reset"
  | "source.import"
  | "transcript.get"
  | "timeline.plan"
  | "render.start"
  | "render.cancel"
  | "render.status";

export interface PlannedMcpToolInfo {
  name: PlannedMcpTool;
  title: string;
  /** Whether the tool changes local files or starts expensive work. */
  mutates: boolean;
  requiresConfirmation: boolean;
  description: string;
}

export const PLANNED_MCP_TOOLS: readonly PlannedMcpToolInfo[] = [
  {
    name: "project.get",
    title: "Read the current project draft",
    mutates: false,
    requiresConfirmation: false,
    description: "Returns the active StudioProject, its schema version and local media reference.",
  },
  {
    name: "project.apply",
    title: "Apply a ProjectCommand",
    mutates: true,
    requiresConfirmation: false,
    description: "Applies one or more validated draft changes (type, palette, output, name).",
  },
  {
    name: "project.reset",
    title: "Reset the draft",
    mutates: true,
    requiresConfirmation: true,
    description: "Restores the default Billboard draft settings.",
  },
  {
    name: "source.import",
    title: "Register a local clip",
    mutates: false,
    requiresConfirmation: true,
    description: "Reads metadata for a local file selected by the user. Never uploads or copies footage.",
  },
  {
    name: "transcript.get",
    title: "Transcribe or fetch timing",
    mutates: true,
    requiresConfirmation: false,
    description: "Runs the local Whisper pipeline (or returns the cached transcript) for the active clip.",
  },
  {
    name: "timeline.plan",
    title: "Compile the timeline",
    mutates: false,
    requiresConfirmation: false,
    description: "Builds a deterministic TimelineSpec from the draft and transcript without rendering.",
  },
  {
    name: "render.start",
    title: "Start a local render",
    mutates: true,
    requiresConfirmation: true,
    description: "Queues the FFmpeg job. Requires an explicit output path and a paid, activated licence.",
  },
  {
    name: "render.cancel",
    title: "Cancel a running render",
    mutates: true,
    requiresConfirmation: false,
    description: "Aborts the current job and removes partial output.",
  },
  {
    name: "render.status",
    title: "Read render progress",
    mutates: false,
    requiresConfirmation: false,
    description: "Returns stage, progress and the RenderResult when the job finishes.",
  },
] as const;
