# Zetta MCP Server

Zetta ships a real **Model Context Protocol (MCP)** server using the official TypeScript SDK (`@modelcontextprotocol/sdk`). It speaks **stdio** and exposes Zetta's local editing services to AI clients: workspace media analysis, recipes, structured projects/editing plans, validation, timeline setters, real asynchronous local FFmpeg renders, progress/wait/cancel and finished output retrieval.

It is not a mock or a second engine. Every tool calls the same workspace resolver, media prober, validators, recipe catalog, composition planner, local FFmpeg engine and render library used by the Studio/API.

## 1. Transport and storage

- **Transport:** stdio only (JSON-RPC over stdin/stdout). There is no HTTP/TCP port or token in this build.
- **stdout is reserved** for MCP protocol messages. All diagnostics/workspace/status logs go to stderr.
- **Projects:** stored as normalised JSON at `<ZETTA_DATA_DIR>/projects/<projectId>.json` (default `<repo>/.zetta`).
- **Renders:** real MP4s and records live in `<ZETTA_DATA_DIR>/renders/`; `render_get` returns the record, Studio local URL and absolute local `outputPath`.
- **Temp work:** under `<ZETTA_DATA_DIR>/tmp/`, cleaned up per operation.
- **Job registry:** render job snapshots/progress are in memory for the server process. Projects and finished render files persist across restarts; live job IDs/listings do not.

## 2. Starting the server

### CLI

```bash
# From the repository under Node.js/npm
npm run --silent mcp -- --workspace /absolute/path/to/footage [--workspace /more/media] [--data-dir /absolute/path/to/zetta-data]

# Direct script execution (avoids npm's own stdout script banner; best for MCP clients)
./node_modules/.bin/tsx src/mcp/stdio.ts --workspace /absolute/path/to/footage --data-dir /absolute/path/to/zetta-data
```

Flags:

| Flag | Meaning |
| --- | --- |
| `--workspace <dir>`, `-w <dir>`, `--workspace=<dir>` | Add a media workspace root; may be repeated. CLI roots are combined with `ZETTA_WORKSPACE_DIRS`. |
| `--data-dir <dir>`, `--data-dir=<dir>` | Sets the process `ZETTA_DATA_DIR` for projects/renders/temp. |
| `--help`, `-h` | Print usage to stderr and exit 0. |

### Environment

- `ZETTA_WORKSPACE_DIRS` — additional media roots, comma-separated or platform-path-separated (e.g. `:` on POSIX). Combined with `--workspace` values.
- `ZETTA_DATA_DIR` — data directory (default `./.zetta`).
- `FFMPEG_PATH`, `WHISPER_BIN_PATH`, `WHISPER_MODEL_PATH`, `WHISPER_LANGUAGE`, `WHISPER_THREADS` — same local runtime overrides as the app (see `.env.example`).

Configured roots are resolved with `realpath`, must exist and be directories, and are deduped. Invalid/missing configured roots cause startup failure with a clear stderr error. With zero roots the server still starts (after a warning), but media tools and project media import return `workspace-not-configured`.

### Npm banner caveat

`npm run mcp -- …` prints npm's `> zetta@… mcp` banner to **stdout**, which can confuse an MCP stdio client. Use `npm run --silent mcp -- …` or launch `tsx src/mcp/stdio.ts` directly in client configs. The MCP server itself never writes non-protocol data to stdout.

### Client configuration example

Configuration keys vary by MCP client; this is a standard stdio server entry. Use absolute paths and a repo `cwd` so `tsx` and fonts resolve:

```json
{
  "mcpServers": {
    "zetta": {
      "command": "/absolute/path/to/zetta/node_modules/.bin/tsx",
      "args": [
        "src/mcp/stdio.ts",
        "--workspace",
        "/absolute/path/to/footage",
        "--workspace",
        "/absolute/path/to/music",
        "--data-dir",
        "/absolute/path/to/zetta-data"
      ],
      "cwd": "/absolute/path/to/zetta"
    }
  }
}
```

The server is verified with the official TypeScript SDK client (in-memory transport in automated tests and stdio in integration smoke runs). Any MCP client that can launch a stdio command can use it; consult your client for its exact config format.

## 3. Security boundary

MCP media tools and project media import accept **workspace-relative paths only**:

- Reject empty paths, NUL bytes, backslashes, absolute paths, Windows drive paths, empty segments (`a//b`), `.`/`..` traversal; a leading `./` is stripped.
- Accept only supported media extensions:
  - video: `mp4, mov, m4v, webm, mkv, avi`
  - image: `jpg, jpeg, png, webp, bmp, gif`
  - audio: `mp3, wav, m4a, aac, flac, ogg, opus, aiff`
- After locating a candidate, resolve its canonical `realpath`; it must be inside one of the configured canonical roots. A symlink inside the workspace that escapes it returns `unsafe-path`. Directories (even named `*.mp4`) return `not-a-file`; unsupported files return `not-media`; missing files return `not-found`.
- Bulk `media_list` skips hidden entries, symlinked files, escaping symlinked directories, ignored directories (`node_modules`, `.git`, `.zetta`, `.next`, `dist`, `build`) and unreadable entries; it caps at 1000 items and depth 12 (defaults: 200 items, depth 5).
- Files are never executed. FFmpeg is invoked through argument-array child processes with validated local paths; there is no shell interpolation. Project/ID arguments use strict patterns (`p-…`, `job-…`, media/segment ids).
- Browser uploads never use the workspace resolver. MCP workspace access is only what you explicitly pass via `--workspace` / `ZETTA_WORKSPACE_DIRS`.

## 4. Tool reference (30 tools)

All tools return MCP text content; JSON payloads are pretty-printed text and also exposed as `structuredContent` for object results. Tool failures return `isError: true` with JSON:

```json
{ "error": { "code": "validation-or-service-code", "message": "Human-readable explanation" } }
```

Common error codes: `invalid-request`, `invalid-plan`, `invalid-project`, `not-found`, `conflict`, `unsafe-path`, `workspace-not-configured`, `invalid-workspace`, `invalid-path`, `not-media`, `not-a-file`, `ffmpeg-unavailable`, `transcription-failed`, `media-analysis-failed`, `render-failed`.

### Capabilities and recipes

| Tool | Inputs | Real behaviour |
| --- | --- | --- |
| `capabilities_get` | none | Server version/description, 12 recipe summaries, workspace configured state/root names, local FFmpeg and Whisper runtime readiness, limits, supported transitions and graphic kinds. |
| `recipe_list` | none | All 12 recipe manifests + default typography/palette/output. |
| `recipe_get` | `recipe` | One recipe manifest and its defaults. |
| `recipe_apply` | `projectId`, `recipe`, optional `recipeParams: { intensity?: 0.5–1.5 }` | Applies recipe defaults and optional intensity to the stored project via shared plan logic; validates and saves. |

### Workspace media (FFmpeg / optional Whisper)

| Tool | Inputs | Real behaviour |
| --- | --- | --- |
| `media_list` | optional `limit` (1–1000), `maxDepth` (1–12) | Lists supported media under configured workspace roots with relative path, kind, name, size, mtime, workspace name. |
| `media_inspect` | `path` | Probes one workspace file with FFmpeg: kind, fileName, size, mtime and probe metadata (dimensions, duration, fps, codecs, hasAudio). |
| `media_frames` | `path`, optional `count` (1–8, default 3), optional `timesMs` (≤8) | Extracts representative JPEG frames (or timed frames) with FFmpeg. Returns JSON metadata text plus inline MCP image content (base64 JPEG). Rejects audio. |
| `media_scenes` | `path`, optional `threshold` (0.05–0.95, default 0.35) | Runs FFmpeg scene-change detection on video; returns cut timestamps (`atMs`). Images return empty scenes; audio is rejected. |
| `media_transcribe` | `path` | Runs the optional local whisper.cpp pipeline (FFmpeg audio extraction → whisper-cli → parsed word-timed transcript). Requires local runtime ready; fails with explicit error when unavailable or no speech. Images are rejected. No fake transcript. |

### Projects and plans

| Tool | Inputs | Real behaviour |
| --- | --- | --- |
| `project_create` | `name`, optional `recipe`, `script`, `output`, `palette`, `typography`, `recipeParams`, `mediaPaths` (workspace-relative array), optional `plan` | Creates a persisted project `p-<uuid>`; optionally imports/probes workspace media into `m-1…` ids, applies an initial `EditingPlan`, validates with paths required and saves. Returns `{ project, summary }`. |
| `project_list` | none | Summaries ordered by most recently updated: id, name, style, counts, estimated duration, last render id. |
| `project_get` | `projectId` | Loads full stored project plus summary. |
| `project_delete` | `projectId` | Deletes the project JSON file; rendered MP4s/library records are untouched. |
| `project_add_media` | `projectId`, `paths` (non-empty workspace-relative array) | Resolves/probes/adds assets with generated `m-N` ids; validates and saves. |
| `project_update` | `projectId`, optional `name`, `script`, `palette`, `typography`, `output`, `recipeParams`, `phraseMode` (`auto`/`manual`) | Updates creative controls, validates and saves. A separate `recipe_apply` resets typography/palette to that recipe's defaults while preserving output settings. |
| `project_set_transcript` | `projectId`, `transcript` (language/model/segments/word timings), optional `fileName` | Validates/coerces and attaches a transcript to the project for auto phrase planning. |
| `project_validate` | `projectId`, optional `requireRenderable` (default false) | Runs shared validation with workspace paths required; returns `valid`, issues, summary. |
| `plan_validate` | `projectId`, optional `plan` | Dry-runs a partial `EditingPlan` against the project without saving; validates with paths required and renderable required; returns `valid`, issues and candidate summary/project if valid. |
| `plan_apply` | `projectId`, `plan` | Applies/saves a partial plan (see plan fields below) after shared validation; rejects invalid plans with `invalid-plan`. Returns updated project + summary. |

`EditingPlan` fields accepted by `project_create.plan`, `plan_validate.plan` and `plan_apply.plan`:

- `recipe`, `recipeParams.intensity`, `palette`, `typography`, `output`, `script`;
- nested `timeline` (`segments`, `audio`, `captions`, `titles`, `graphics`, `soundBed`) **or** top-level convenience fields `segments`, `audio`, `captions`, `titles`, `graphics`, `soundBed`; nested `timeline` keys take priority over top-level fields; omitted keys preserve existing effective timeline values.
- Segments: `id?`, `mediaId`, `sourceStartMs?`, `sourceEndMs?`, `durationMs?` (100–600000, stills/caps), `transition?` (`cut|fade|dip-black|slide-left|slide-up|zoom|flash|wipe`), `transitionDurationMs?` (80–3000), `fit?` (`cover|contain`), `volume?` (0–2), `label?`.
- Audio layers: `id?`, `mediaId`, `startMs`, `endMs?`, `sourceStartMs?`, `volume?` (0–2), `fadeInMs?`, `fadeOutMs?` (≤10000), `loop?`.
- Captions: `id?`, `text`, `startMs`, `endMs`, `emphasis?` (≤4 tokens).
- Titles: `id?`, `text`, `startMs`, `endMs`, `kicker?`, `position?` (`center|lower|upper|full`).
- Graphics: `id?`, `kind` (`lower-third|stat-card|callout|checklist|chapter`), `text`, `startMs`, `endMs`, optional `subtitle`, `value`, `items` (≤6).
- `soundBed` boolean (ambient procedural sound on by default).

### Timeline convenience setters

These call `plan_apply` with the corresponding timeline field and persist immediately:

| Tool | Replaces |
| --- | --- |
| `segments_set` | `{ projectId, segments }` — ordered visual timeline segments |
| `captions_set` | `{ projectId, captions }` — timed burned-in captions |
| `titles_set` | `{ projectId, titles }` — structured title cards |
| `graphics_set` | `{ projectId, graphics }` — lower-thirds/stat cards/callouts/checklists/chapters |
| `audio_layers_set` | `{ projectId, audio }` — external audio layers |

### Rendering and output

| Tool | Inputs | Real behaviour |
| --- | --- | --- |
| `render_start` | `projectId` | Verifies FFmpeg availability, creates a job id immediately and starts a real async local render via `runWorkspaceProjectRender` (validates project, resolves workspace media, probes, plans, encodes). Returns initial job snapshot; failures surface in job status rather than simulated success. |
| `render_status` | `jobId` | Returns status (`queued|running|cancelling|cancelled|succeeded|failed`), progress, stage/message, timestamps, error, render record/outputPath, and the last 60 progress/stage events. |
| `render_wait` | `jobId`, optional `timeoutMs` (1000–600000, default 600000) | Waits for terminal status and returns final snapshot. |
| `render_cancel` | `jobId` | Aborts queued/running render via AbortController; terminal jobs return unchanged. Job eventually reports terminal `cancelled`. |
| `render_list` | optional `projectId` | Lists in-process render job snapshots, newest first. |
| `render_get` | `jobId` | Fails with `conflict` unless succeeded; on success returns `{ job, outputPath, url, record }` where `outputPath` is the absolute local `.zetta/renders/r-….mp4` file and `url` is `/api/renders/<id>/file` on the local Studio app. |

Rendering details: composition uses the shared planner/engine; output is H.264/AAC MP4; transitions, still timing, video trims, audio layers, sound bed, captions, titles, graphics and one of 12 recipes apply exactly as documented in `docs/ARCHITECTURE.md`. Identical project/media plans reuse the content-hash cached render file when present. CPU-only; timeline cap 10 minutes; no fake frames or placeholder output.

## 5. Resources (3 static + 2 templates)

| URI | Content |
| --- | --- |
| `zetta://capabilities` | Same JSON payload as `capabilities_get` (recipes, runtime readiness, workspace names, limits). |
| `zetta://recipes` | All 12 recipe manifests with defaults/treatments and caps. |
| `zetta://projects` | Current stored project summaries. |
| `zetta://projects/{projectId}` (template) | Full stored `StudioProject` JSON. Listing returns all project resources; reading a missing project errors. |
| `zetta://renders/{jobId}` (template) | Render job snapshot JSON (status/progress/output metadata). Listing returns in-process jobs. |

## 6. Prompts (3)

| Prompt | Arguments | Purpose |
| --- | --- | --- |
| `script-to-short` | `idea` (required), `recipe` (optional) | Guides an agent to inspect workspace media if relevant, create a project, apply a plan, validate, render locally, poll status and report the real output only after success. |
| `edit-from-media` | `projectId` (required), `brief` (optional) | Loads the project snapshot/summary into context and asks the agent to audit/improve it using workspace media analysis, then validate and render locally. |
| `improve-captions` | `projectId` (required) | Loads project JSON and guides caption/title/graphic pacing edits with timing bounds, emphasis tokens, plan apply, validation and optional render. |

Prompts themselves only produce instruction messages; they do not perform work. The agent calls the real tools.

## 7. Suggested agent workflow

1. Call `capabilities_get` / `recipe_list` (or read `zetta://recipes`) to learn limits, workspace state and recipe IDs; never invent a recipe id.
2. Call `media_list` then `media_inspect` (and optionally `media_frames`, `media_scenes`, `media_transcribe`) on workspace media you want to use. Paths must be the workspace-relative paths returned by `media_list`.
3. Call `project_create` with `name`, `recipe`, optional `script`/`output` and `mediaPaths`. Inspect returned `media[].id` values (typically `m-1`, `m-2`, …).
4. Call `plan_apply` (or individual setters) with segments referencing real media ids, valid trim/duration/timing, optional transitions, captions/titles/graphics/audio, and `soundBed`.
5. Call `plan_validate`/`project_validate` with `requireRenderable: true`; fix reported issue paths before rendering.
6. Call `render_start`, then `render_status` or `render_wait`. Use `render_cancel` to abort if needed.
7. Only after status `succeeded`, call `render_get` and use the real `record`, `outputPath` and local Studio `url`. Do not claim a render exists before success.

Annotations mark read-only tools (`capabilities_get`, recipe/media read tools, project get/list/validate, plan_validate, render status/list/get) and `project_delete` as destructive. Tool arguments are validated with Zod schemas in addition to shared project validation.

## 8. Verification

Automated coverage in `src/server/editing/mcp-server.test.ts`:

- Connects the official SDK `Client` to the real server using the SDK's in-memory transport pair.
- Verifies exactly 30 tools, the resource URIs/templates and prompts.
- Generates tiny real MP4/JPG/WAV assets with the bundled FFmpeg inside a temp workspace, then checks `media_list`, `media_inspect`, `media_frames` (inline JPEG), `media_scenes`, and denial of traversal/absolute/symlink-escape/missing paths.
- Creates a project importing all three media kinds, applies/validates a multi-source plan, exercises project/media/transcript/setter/recipe tools, project resources and error handling.
- Starts and waits on a **real local render**, verifies the output file is an MP4 (`ftyp`) via `render_get`, checks render listing/resource and conflict paths, and separately starts a long render and cancels it through `render_cancel` to confirm terminal `cancelled`.
- Confirms invalid tool names/arguments/recipes and unsafe media paths return structured errors.

Manual stdio verification (recommended after changes):

```bash
# 1. Launch the official client against the real stdio process with a workspace
#    (use ./node_modules/.bin/tsx so npm's banner does not touch stdout).
# 2. List tools/resources, call capabilities_get, inspect a local clip,
#    create a project, apply a plan, render_start -> render_wait -> render_get.
# 3. Independently verify the output MP4 with the bundled FFmpeg:
#    ffmpeg -hide_banner -i <outputPath>   # metadata (H.264/AAC, dimensions, duration)
#    ffmpeg -v error -i <outputPath> -f null -   # full decode check
```

The standard repository gates remain `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.

## 9. Limitations

- stdio only; no HTTP/SSE/WebSocket or remote auth transport.
- No cloud rendering/GPU; local CPU encode only; 10-minute output cap and documented asset/segment/cue caps.
- Render jobs are in-memory per process; restarting loses live job IDs/progress (projects and finished `.zetta/renders` files persist).
- `render_get` returns metadata and a local filesystem path/Studio URL; it does not return the MP4 bytes as an MCP binary resource.
- `media_transcribe` requires the optional local Whisper runtime to be installed/configured; it is not bundled in git and managed setup currently targets Linux x64.
- No payment/licence tools; payments and device activation are planned, not implemented.
- No semantic AI segmentation/matting/tracking/generative video: analysis is FFmpeg probing/frame extraction/scene detection and optional real Whisper transcription.
