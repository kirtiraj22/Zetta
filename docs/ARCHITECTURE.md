# Zetta Architecture

This document describes the current Zetta build: a local-first, multi-source video creation platform with 12 live creative recipes, a shared editing/validation/composition/render core, a Studio UI and a real MCP stdio server for external AI clients. Planned surfaces (payments, licensing, desktop packaging) are labelled as such in the UI and below.

> **Honesty rule:** browser previews are approximate; finished MP4s are only shown from real render records whose files exist in `<ZETTA_DATA_DIR>/renders`. Workspace analysis, transcription and rendering fail loudly instead of returning fake success or placeholder output. The seven recipes without pre-rendered demo clips use labelled static recipe studies, not fake videos.

## 1. Status at a glance

| Area | Status | Where |
| --- | --- | --- |
| Marketing site (`/`, `/styles`, `/renders`) | **Available** — 12-recipe catalogue, five real demo MP4s, seven labelled recipe studies, workflow, local-first pipeline, build ledger, planned pricing, FAQ, local output library | `src/app/page.tsx`, `src/app/styles/page.tsx`, `src/app/renders/page.tsx`, `src/components/marketing/`, `src/config/` |
| Studio (`/studio`) | **Available** — 3-column desktop shell, stacked mobile, multi-source import, automatic single-clip mode, timeline controls for video/image/audio segments, captions, titles, graphics and audio layers, 12-style picker, local Whisper controls, approximate composition preview, output shelf | `src/features/studio/`, `src/app/studio/page.tsx` |
| Shared editing model | **Available** — `MediaAsset`, `TimelinePlan`, segments, transitions, audio layers, captions, titles, graphics, `EditingPlan`, normalisation, validation, plan application, duration grouping | `src/features/editing/` |
| Creative recipes | **Available** — 12 versioned recipes with manifests/treatments, typography, palette, phrase planning, ASS overlay, camera/grade and procedural sound | `src/features/styles/`, `src/features/rendering/ass.ts`, `src/server/local-processing/render/engine.ts`, `sound.ts` |
| Local FFmpeg analysis | **Available** — metadata probe from FFmpeg banner output, JPEG frame extraction, scene-boundary detection; no ffprobe | `src/server/local-processing/render/probe.ts`, `src/server/editing/media.ts` |
| Multi-source composition engine | **Available** — deterministic composition compiler, cut runs, eight transitions, still image timing, video trim/volume/fit, titles/graphics/captions ASS, sound bed + source audio + external music layers, one local FFmpeg encode, content-hash cache, cancel, progress | `src/server/local-processing/render/composition.ts`, `engine.ts`, `src/server/editing/render-service.ts` |
| Legacy single-clip renderer | **Available (preserved)** — single video with no explicit timeline retains original `runLocalRender` path | `src/server/local-processing/render/engine.ts`, `src/app/api/render/route.ts` |
| Optional local transcription | **Available after explicit setup** — managed whisper.cpp binary + tiny.en model download for Linux x64, or custom `WHISPER_BIN_PATH`/`WHISPER_MODEL_PATH` | `src/server/local-processing/transcribe.ts`, `runtime.ts`, `provision.ts`, `src/app/api/transcription/route.ts` |
| MCP stdio server | **Available** — official TypeScript MCP SDK; 30 tools, 3 resources + 2 resource templates, 3 prompts; workspace containment; project store; async render jobs with progress/wait/cancel/retrieval | `src/mcp/stdio.ts`, `src/server/editing/mcp-server.ts`, `render-jobs.ts`, `projects.ts`, `workspace.ts` |
| Output library & download | **Available** — `/api/renders`, persisted records, Range-enabled `/api/renders/<id>/file`, HEAD, delete UI | `src/server/local-processing/render/library.ts`, `src/app/api/renders/`, `src/features/rendering/components/RenderLibrary.tsx` |
| Payments, Dodo checkout, licence activation | **Planned — not implemented** | Price cards only; no checkout code or secrets are read |
| Background removal/matting, object tracking, semantic scene AI, generative video | **Not implemented** | — |

## 2. System shape

```
Browser (Studio)                         External MCP client (stdio)
  localStorage draft                       JSON-RPC over stdin/stdout
  in-memory File handles                   (official @modelcontextprotocol/sdk)
        │                                           │
        ▼                                           ▼
Next.js routes                            src/mcp/stdio.ts
  POST /api/render  (multipart)             └─ createZettaEditingMcpServer()
  POST /api/transcription                       ├─ media tools ──┐
  GET  /api/renders, /file                      ├─ project tools ─┤
  GET  /api/renders/<id>/file                   ├─ plan tools ────┤
        │                                        └─ render tools ─┤
        │                                                         ▼
        │                 src/server/editing/ (workspace, media, projects,
        │                 render-jobs, render-service, MCP server)
        │                                   │
        └──────────────┬────────────────────┘
                       ▼
        Shared editing foundation (src/features/editing/)
          contracts, normalisation, validation, plan apply, effective timeline
                       │
                       ▼
        src/server/local-processing/
          FFmpeg probe / frames / scenes / Whisper
          render/plan.ts (legacy) + render/composition.ts (multi-source)
          render/engine.ts (FFmpeg graph + ASS + sound + cache + library)
                       │
                       ▼
        Local disk: <ZETTA_DATA_DIR> (default ./.zetta)
          renders/  projects/  models/  runtime/  tmp/
```

There is **no second editing engine**. Studio and MCP differ in how they obtain media and projects:

- Studio holds uploaded `File` objects in browser memory, uploads them as multipart data to `/api/render`, and validates/drafts in the browser with the shared TypeScript model.
- MCP resolves media only inside explicitly configured workspace roots and stores projects as JSON files in `<ZETTA_DATA_DIR>/projects`.
- Both call the same validation, recipe catalog, `compileCompositionPlan`, `runLocalCompositionRender`, ASS/sound builders, render library and record format. Studio's legacy single-video/no-timeline path is the only preserved alternate render entry point (`runLocalRender`).

## 3. Directory map

```
src/
├─ app/
│  ├─ page.tsx, styles/page.tsx, renders/page.tsx, studio/page.tsx
│  └─ api/
│     ├─ render/route.ts                 # multipart render API (legacy + composition)
│     ├─ renders/route.ts                # list render records
│     ├─ renders/[id]/file/route.ts      # stream MP4/HEAD with Range support
│     └─ transcription/route.ts          # opt-in local Whisper job stream
├─ components/
│  ├─ marketing/                         # landing, 12-card gallery, StyleSpecimen, pricing/FAQ
│  └─ ui/                                # buttons, badges, controls, primitives
├─ config/
│  ├─ demos.ts                           # 5 real demo IDs + scripts/credits; 7 have no demo clip
│  ├─ marketing.ts                       # FAQ, workflow, build ledger
│  └─ site.ts                            # nav, footer, version/tagline
├─ features/
│  ├─ editing/
│  │  ├─ contracts.ts                    # shared editing types
│  │  ├─ validation.ts                   # normalisation, validation, plan apply, duration estimate
│  │  └─ validation.test.ts
│  ├─ studio/
│  │  ├─ components/StudioShell.tsx      # orchestration, media library, render calls
│  │  ├─ components/SourcePanel.tsx      # import, media list, re-attach state
│  │  ├─ components/controls/TimelineControls.tsx
│  │  ├─ components/InspectorPanel.tsx, PreviewStage.tsx, OutputShelf.tsx
│  │  ├─ preview/                        # approximate style/overlay study compositions
│  │  ├─ hooks/                          # local video, render stream, transcription, playback
│  │  └─ store.ts                        # localStorage draft store/normalisation
│  ├─ styles/
│  │  ├─ catalog.ts                      # single source of truth for 12 recipes
│  │  ├─ palettes.ts, planning.ts        # presets, phrase/word timing helpers
│  ├─ rendering/
│  │  ├─ ass.ts                          # 12-style ASS overlay/title/graphic/panel builder
│  │  ├─ contracts.ts, timeline.ts       # render stream + phrase contracts/helpers
│  │  └─ components/RenderLibrary.tsx
│  ├─ processing/                        # Whisper JSON parsing
│  ├─ commercial/plans.ts                # planned pricing copy (not connected)
│  └─ automation/contracts.ts            # shared future/automation contracts
├─ mcp/stdio.ts                          # MCP CLI entry point (stdout reserved for JSON-RPC)
└─ server/
   ├─ editing/
   │  ├─ workspace.ts                    # configured root resolution + safe media containment
   │  ├─ media.ts                        # probe, inspect, import, frames, scenes, transcribe
   │  ├─ projects.ts                     # persisted project CRUD + plan/validation service
   │  ├─ render-service.ts               # upload vs workspace render boundary
   │  ├─ render-jobs.ts                  # async renders, progress snapshots, cancel
   │  ├─ mcp-server.ts                   # 30 tools, resources, prompts
   │  └─ errors.ts
   └─ local-processing/
      ├─ ffmpeg.ts                       # resolve bundled ffmpeg-static / FFMPEG_PATH
      ├─ runtime.ts, provision.ts        # Whisper/machine runtime status + opt-in setup
      ├─ transcribe.ts, whisper-cli.ts   # FFmpeg audio extract -> whisper.cpp -> transcript
      ├─ paths.ts                        # ZETTA_DATA_DIR layout
      ├─ render/
      │  ├─ plan.ts, cut-plan.ts         # legacy single-clip plan/auto-cut planning
      │  ├─ probe.ts                     # FFmpeg banner metadata parser
      │  ├─ composition.ts               # multi-source composition compiler
      │  ├─ engine.ts                    # legacy + composition FFmpeg graph/render
      │  ├─ sound.ts                     # 12 deterministic procedural WAV beds
      │  └─ library.ts                   # render records/files under .zetta/renders
      └─ run-process.ts, stream-response.ts
```

## 4. Shared editing model

Defined in `src/features/editing/contracts.ts` and `src/features/studio/types.ts`:

- `MediaAsset`: id, kind (`video` / `image` / `audio`), fileName, optional mime/size/path/duration/dimensions/hasAudio. `path` is workspace-relative for MCP projects and omitted for browser uploads.
- `TimelinePlan`: ordered `segments`, optional `audio`, `captions`, `titles`, `graphics`, `soundBed`.
  - `TimelineSegment`: video/image media id, source in/out, image or cap duration, transition from previous segment + duration, `cover`/`contain`, source volume `0–2`, label.
  - `TimelineAudioLayer`: audio media id, output start/end, source start, volume, fade in/out, `loop`.
  - `TimelineCaption`: text, start/end, emphasis tokens.
  - `TimelineTitle`: kicker/text/position/timing; `TimelineGraphic`: lower-third, stat-card, callout, checklist or chapter with optional subtitle/value/items.
- `EditingPlan`: partial plan accepted by MCP plan/apply tools: recipe/recipeParams, output/palette/typography patches, script and timeline fields (nested `plan.timeline` or top-level convenience fields; nested wins).
- `StudioProject`: full draft/project JSON (version 1) including styleId, typography, palette, output, overlay flag, script, transcript/source, phrase mode/edits, lastRender, optional media/timeline/recipeParams.

### Normalisation and validation (`validation.ts`)

- Media assets: valid id pattern, dedupe, safe relative paths only, kind inference from kind/MIME/extension, bounded numeric metadata; max 64.
- Timeline normalisation: segment/cue ids generated or deduped, numeric ranges clamped, transition/fit/graphic/position enums defaulted, image duration `100–600000 ms`, captions/titles/graphics/audio capped by constants.
- `getEffectiveTimeline(project)`: uses explicit `project.timeline`; otherwise derives a single-source timeline from visual `project.media` in order (images get 3000 ms). Audio-only projects return no visual timeline. This preserves single-clip drafts while letting multi-source additions render.
- `validateProject(project, { requireMediaPaths, requireRenderable })`: reports structured issues for unsafe paths, unknown/dangling media, audio in visual segments, trim/range violations, bad/duplicate segment ids, timeline total duration > 10 min, audio/title/graphic/caption cues outside valid ranges or referencing wrong kinds, and optional path/renderable requirements.
- `applyEditingPlan(project, plan)`: pure updater. Recipe switches replace typography/palette with recipe defaults while preserving output; partial typography/palette/output patches merge/clamp; recipe intensity clamps `0.5–1.5`; top-level timeline conveniences merge into the effective timeline and nested `plan.timeline` overrides them.
- `estimateTimelineDuration`: mirrors composition grouping exactly. Consecutive `cut` segments concatenate into a run; a non-cut transition starts a new run and overlaps between the accumulated output and incoming run by `max(1, floor(min(requested, total*0.5, group*0.5)))`.

### Shared plan limits

| Limit | Value |
| --- | --- |
| Media assets | 64 |
| Timeline segments | 80 |
| Audio layers | 24 |
| Captions | 500 |
| Titles | 80 |
| Graphics | 80 |
| Project output duration | 10 minutes (`600000 ms`) |
| Upload per file / total | 1 GB / 2 GB |

## 5. Recipes and creative layers

`src/features/styles/catalog.ts` is the single source of truth for all 12 recipes:

`billboard`, `eclipse`, `layercut`, `afterglow`, `gridlock`, `documentary`, `newsprint`, `sketchbook`, `cinematic`, `retro`, `explainer`, `minimal`.

Each recipe has a manifest (name, version, status, tagline, description, bestFor, highlights, pacingNote, defaults, treatment metadata) and a phrase builder. The recipe is used consistently by:

- the Studio style picker and approximate preview studies (`src/features/studio/preview/`);
- phrase planning (`src/features/styles/planning.ts` / `src/features/studio/phrases.ts`);
- ASS overlay composition (`src/features/rendering/ass.ts`) — style-specific type, captions, title cards, graphic cards/callouts/chapters, panels and geometric draws built with vector drawing primitives (`AssBuilder.shape`), not ASS bitmap drawings (`\p1` is never used);
- camera motion and grade tables in `engine.ts` (`CAMERA`, `GRADE`);
- deterministic stereo 48 kHz 16-bit WAV sound beds (`sound.ts`);
- marketing catalogue (`/styles`, `StyleGallery`), which shows real demo videos only for the five IDs in `src/config/demos.ts` and a labelled `StyleSpecimen` for the other seven.

The original five demo MP4s in `public/demos/` were rendered locally from silent stock footage; see `public/demos/CREDITS.md`. No stock assets were added for the newer recipes.

## 6. Render pipeline

### 6.1 Shared boundary

`src/server/editing/render-service.ts`:

- `runWorkspaceProjectRender` — loads a stored project, validates with workspace paths required and renderable required, resolves used media inside configured workspace roots (kind must match), probes through `runLocalCompositionRender`, then records `lastRender` on the project.
- `runUploadedProjectRender` — coerces the posted project, validates with `requireMediaPaths: false` and renderable required, maps uploaded temp files to media assets, calls `runLocalCompositionRender`.
- Both call the same `validateProject`, `coerceRenderProject`, composition planner and engine.

`src/app/api/render/route.ts` accepts multipart form data:

- `project` — JSON draft.
- Files as `file:<assetId>` (explicit multi-source contract) or legacy `file` / `files`.
- A single video with no explicit timeline and legacy `file` uses `runLocalRender` (legacy path).
- Multi-source/image/audio/explicit-timeline requests use `runUploadedProjectRender`.
- Uploads are streamed to `<ZETTA_DATA_DIR>/tmp/upload-<uuid>/`, cleaned up in `finally`, and errors are streamed as NDJSON render events. Limits: 64 files, 1 GB/file, 2 GB total, 10 min output.

### 6.2 Composition planning (`composition.ts`)

`compileCompositionPlan({ project, media })`:

1. Reads the effective timeline; derives output dimensions/fps and recipe manifest.
2. For each segment: validates media exists and is video/image; probes source duration; clamps video in/out ranges; assigns image duration (`100 ms` minimum, default 3000 ms); records fit, transition, volume, label and media input index. `sourceDurationMs` sums visual clip durations; `sourceName` summarises unique visual file names.
3. Groups consecutive hard cuts into runs. Non-cut transitions overlap between the accumulated output duration and the incoming run; each group overlap is `max(1, floor(min(requested, total*0.5, group*0.5)))`. Output duration must be > 0 and ≤ 10 minutes.
4. Resolves external audio layers: must reference audio assets; start clamps to output; non-looping layers cap at the remaining source duration (`probe.durationMs - sourceStartMs`) and are dropped if they start at/after output end or have no source left; fades clamp to layer length; looping layers fill to timeline end.
5. Builds captions into phrases (choosing emphasized/longest emphasis word) or falls back to the recipe/script phrase planner; guarantees at least one phrase.
6. Carries titles/graphics/sound-bed flag/intensity; computes a deterministic `specHash` (version + style/recipe version + typography/palette/output + recipe params + probed media metadata + clips/ranges + audio layers + phrases + titles/graphics + soundBed). The hash is used as the real render cache key (`r-<hash>`), so identical projects/media metadata reuse the existing MP4 when the file still exists.

### 6.3 FFmpeg composition (`engine.ts`)

`runLocalCompositionRender`:

1. Probes every media input with FFmpeg banner parsing (kind checked), builds the composition plan.
2. Checks cache `r-<specHash>` in the render library; a valid existing non-empty file returns immediately with a progress/complete event.
3. Generates the overlay ASS file and (if enabled) a deterministic WAV sound bed in a per-render temp directory.
4. Builds one FFmpeg `-filter_complex` graph:
   - loop still images (`-loop 1 -framerate fps -i file`) and trim video ranges;
   - `cover` (scale+crop) or `contain` (scale+pad with palette background);
   - concatenate hard-cut runs and join runs with `xfade`/`acrossfade` transitions (`fade`, `dip-black`, `slide-left`, `slide-up`, `zoom`, `flash`, `wipe`);
   - recipe grade (`eq`, `unsharp`, `noise`, `vignette` as defined per style) and animated camera crop;
   - burn ASS typography/phrases/titles/graphics via `ass=...:fontsdir=...`;
   - audio graph: source clip audio (volume, trim, loudness) + optional procedural sound bed + external audio layers (source start/end, fades, delay/placement), mixed and limited to output duration. `-stream_loop -1` is used for looping audio inputs.
5. Encodes H.264 High (`libx264`, yuv420p, faststart) with AAC 192 kbps stereo 48 kHz at the requested fps/size for exactly `plan.outputDurationMs`; maps `[vout]`/`[aout]`, runs with `-progress pipe:1` for real progress events, and cleans up the temp dir in `finally`.
6. Saves the final MP4 as `<ZETTA_DATA_DIR>/renders/r-<hash>.mp4` and a JSON record via `saveRenderRecord`, then emits `complete`.

Cancellation aborts the child process via `AbortSignal`; the engine reports `cancelled`, and MCP render jobs map it to terminal `cancelled`.

The legacy `runLocalRender` path remains for single-clip auto mode: FFmpeg probe, legacy cut/phrase plan, ASS overlay, sound bed, single FFmpeg graph, content-hash cache and library record.

### 6.4 Analysis helpers

- `probe.ts` parses FFmpeg `-i` banner output (duration, width/height, fps, codecs, audio presence). Images report zero duration and dimensions; video/audio require readable duration; no ffprobe.
- Frame extraction uses FFmpeg to write JPEGs into a temporary directory, returns inline base64 image content plus metadata; supports video/image (rejects audio).
- Scene detection runs `select='gt(scene,threshold)',showinfo` through FFmpeg null output and returns cut timestamps filtered away from the first/last 100 ms.

## 7. Studio state and data flow

- `store.ts` normalises project drafts (including optional multi-source fields) and persists to `localStorage` key `zetta.studio.project.v1` with debounced save status. Drafts remain valid across older single-clip shapes.
- `SourcePanel` handles video/image/audio selection and per-asset re-attach. `StudioShell` keeps `runtimeFiles: Record<assetId, File>` and object URLs in memory; after reload those handles are gone, so missing runtime file ids are derived from the effective timeline/visual assets, shown in the Preview/timeline, and block Generate until re-attached from Source.
- Single video without timeline uses the original local preview/auto flow and `runLocalRender`. Adding extra files, images/audio or timeline edits switches to composition mode; the Preview stage shows an approximate summary/primary visual and calls out missing files/re-attach needs.
- `TimelineControls` edits segments (trim/source ranges, image durations, transitions, fit, volume), captions, titles, graphics and audio layers; `InspectorPanel` edits typography/palette/output/script/recipe intensity.
- `useLocalRender` posts to `/api/render` with `file:<assetId>` entries for composition mode and streams NDJSON progress/stage/complete/error events; cancellation aborts the request. Finished records refresh the output shelf and `/renders`.
- Renders are served from `<ZETTA_DATA_DIR>/renders`; `/api/renders/<id>/file` supports HEAD and single-range GET for browser playback/seeking.

## 8. MCP server architecture

- Entry point: `src/mcp/stdio.ts` (`npm run --silent mcp -- …` or `./node_modules/.bin/tsx src/mcp/stdio.ts`). stdout is exclusively the MCP JSON-RPC channel; diagnostics, workspace resolution and warnings go to stderr. Npm's own script banner goes to stdout, so `--silent` or direct tsx is recommended for clients (see `docs/MCP.md`).
- Transport: official SDK `StdioServerTransport` + `McpServer`; official client SDK used in tests/integration.
- Workspace roots: `--workspace/-w` repeated CLI flags plus `ZETTA_WORKSPACE_DIRS` (comma/platform-delimited). Roots are canonicalised with `realpath`, must exist and be directories, and are deduped. No workspace means read/import tools return `workspace-not-configured` (server still starts and warns).
- Security boundary in `workspace.ts`:
  - relative, safe paths only: rejects empty, NUL, backslash, leading `/`, drive letters, empty/dot/dotdot segments; accepts a leading `./` by stripping it;
  - supported extensions map to video/image/audio; unsupported -> `not-media`;
  - candidate `realpath` must stay inside a configured root; escaping symlinks -> `unsafe-path`; must resolve to a regular file;
  - bulk listing skips hidden entries, ignored dirs (`node_modules`, `.git`, `.zetta`, `.next`, `dist`, `build`), symlinked files and escaping/duplicate directories; limits 1–1000 items, depth 1–12.
- Project service (`projects.ts`) stores normalised `StudioProject` JSON under `<ZETTA_DATA_DIR>/projects/<id>.json` with safe ID pattern and atomic temp+rename writes. CRUD, media import, plan apply, validation, transcript attachment and render recording all call shared validators; invalid projects/plans throw structured `EditingServiceError` codes.
- Render jobs (`render-jobs.ts`) keep in-memory snapshots (`queued`/`running`/`cancelling`/`cancelled`/`succeeded`/`failed`), progress/stage/error events, AbortController cancellation, and output metadata/path. Jobs wrap `runWorkspaceProjectRender`, so no simulated rendering. Live job registry resets on process restart; project JSON and render library files remain on disk.
- Exposed surface: 30 tools (capabilities/recipes/media/projects/plans/setters/render), 3 resource endpoints + 2 templates (`zetta://capabilities`, `zetta://recipes`, `zetta://projects`, `zetta://projects/{projectId}`, `zetta://renders/{jobId}`) and 3 prompts (`script-to-short`, `edit-from-media`, `improve-captions`). See `docs/MCP.md` for the full catalogue.

## 9. Local processing and privacy

- All processing routes are local Next.js/server routes; no cloud service is called for analysis, transcription, planning, rendering or export. The only network request the app itself initiates is the explicit opt-in Whisper runtime/model download. Fonts, styles, scripts and demo assets are served locally; external links on the marketing site (for example demo footage credits) are ordinary links opened by a visitor and are not fetched as page assets.
- `.zetta/` (or `ZETTA_DATA_DIR`) is gitignored; uploaded temp files are removed after render/transcription jobs; renders and host projects stay until the user deletes them.
- FFmpeg is resolved from bundled `ffmpeg-static` unless `FFMPEG_PATH` is set; child processes are spawned with argument arrays, never a shell.
- Whisper runtime status is checked before transcription; missing binary/model or no detected speech produces explicit errors.

## 10. Test and verification map

Run:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Automated Vitest coverage (17 files, 132 tests at the time of writing):

- `src/features/editing/validation.test.ts` — media/timeline normalisation, safe paths, effective timeline, validation errors, renderable/path requirements, hard-cut/transition duration grouping, immutable plan application and nested-timeline priority.
- `src/server/editing/workspace.test.ts` — directory list parsing, root canonicalisation/dedupe, safe nested paths, traversal/absolute/backslash/NUL rejection, escaping file/directory symlinks, non-file/media rejection, safe listing/filtering/limits.
- `src/server/local-processing/render/composition.test.ts` — multi-source plan duration/grouping, trim/clamp/labels, image handling, audio loop/non-loop capping, captions/words, deterministic/change-sensitive hashes, phrase fallback, missing/wrong-kind/overlong errors.
- `src/server/editing/mcp-server.test.ts` — official MCP SDK client connected over in-memory transport to the real server: 30-tool/resource/prompt discovery, capabilities/recipes, workspace media list/inspect/frames/scenes and escape denial, project CRUD/resources/planning/setters/validation, a **real local composition render to an MP4** (`ftyp` checked) with status/list/resource/`render_get`, render error conflict path, real long-render cancellation, argument validation and batch output.
- Existing suites remain: ASS overlay tests (including all 12 styles, deterministic output, no `\p1`), render-core tests (legacy plan/cut, sound beds for all 12 styles, render library), store/phrase/transcription/Whisper JSON/timeline/ffmpeg/billboard tests.

Manual/local end-to-end verification performed on Linux x64 against a production build:

- Playwright Studio E2E on `http://localhost:3100` against the production build: 12 style radios; video/image/audio import; Edit tab timeline with trim, image fit, fade, source volume, audio layer, caption, title and stat-card graphic persisted; recipe switch to Cinematic; real 3-source composition render to a 720×1280 MP4 served with HTTP Range support; finished MP4 tag check; reload showing missing handles and blocking Generate; per-asset re-attach; cached re-render; `/renders` library check; and `/` + `/styles` checks for 12 cards, 5 real videos, 7 labelled studies, media availability and no horizontal overflow.
- MCP stdio smoke using the official SDK stdio client and direct `tsx` launch (no npm banner on stdout): tool/resource/prompt discovery, workspace media inspection, escape denial, project/plan validation, real 950 ms 3-source render with progress events, `render_wait`/`render_get`, persisted project and output path.
- Independent FFmpeg metadata and full decode verification of both the Studio and MCP stdio rendered MP4s (`ffmpeg -v error -i <file> -f null -`).

## 11. Known gaps / intentional non-claims

- Payments/licences: unimplemented; pricing is planned copy.
- No semantic AI beyond local Whisper transcription and FFmpeg scene detection; no auto b-roll, object/face detection, matting/background removal, tracking, generative models or built-in chat agent.
- Preview is approximate; timeline composition previews are not frame-accurate.
- Only five of twelve recipes have pre-rendered demos; seven are labelled static studies linking to live Studio recipes.
- Whisper managed setup is Linux x64 only; other platforms need explicit binary/model env configuration.
- Local rendering is CPU-only and intentionally limits timelines to 10 minutes and projects to the documented caps; it is not a distributed/cloud render farm.
- MCP job state is in-process; finished render metadata persists, but live job IDs/progress snapshots do not survive restart. Output retrieval gives local metadata/path and local Studio URL, not MP4 bytes over MCP.
