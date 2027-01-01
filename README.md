# Zetta

**Local-first video creation and editing.** Import video, images and audio; shape a multi-source timeline with captions, titles, graphics and sound; choose one of **12 live creative recipes**; and render a real MP4 on your own machine. A real **MCP stdio server** lets your own AI client inspect authorised workspace media and drive the same projects, validation, composition planner and renderer as the Studio.

No cloud upload, render credits, paid AI APIs or fake processing are required. Cutting, compositing, typography, titles, graphics, camera motion, grading, sound synthesis/mixing and H.264/AAC encoding all run locally through the bundled `ffmpeg-static` binary. Automatic transcription uses local `whisper.cpp` after an explicit opt-in tool download.

## What is live in this build

- **Studio multi-source editing** — video, still-image and audio imports; ordered timeline segments with trims, durations, fit modes (`cover` / `contain`), source volume and transitions (`cut`, `fade`, `dip-black`, `slide-left`, `slide-up`, `zoom`, `flash`, `wipe`); timeline captions; title cards; graphics/callouts (lower-third, stat card, callout, checklist, chapter); external audio layers with trim, fades, volume, looping and a procedural sound bed.
- **12 live recipes** — Billboard, Eclipse, Layercut, Afterglow and Gridlock (original five) plus Documentary, Newsprint, Sketchbook, Cinematic, Retro, Explainer and Minimal. Each recipe is a versioned data definition with typography, palette, phrase planning, pacing, camera/grade treatment, ASS overlay language, composition grammar, procedural sound and treatment metadata. See the [styles page](http://localhost:3000/styles) and `src/features/styles/catalog.ts`.
- **One shared editing foundation** — browser drafts, the render API and MCP all use the same schema (`src/features/editing/`), normalisation/validation, effective timeline, plan application, composition compiler (`src/server/local-processing/render/composition.ts`) and local FFmpeg engine.
- **Real local rendering** — single-clip legacy renders keep the original one-clip path; any project with multiple sources, images/audio or an explicit timeline uses the composition engine. Output is a real H.264/AAC MP4 saved to `.zetta/renders`, with content-hash caching, progress, cancellation, playback and download.
- **Local media analysis** — FFmpeg-only metadata probing, representative frame extraction (JPEG) and scene-boundary detection (`select` + `showinfo`), with no ffprobe dependency. No fake semantic understanding.
- **Optional local Whisper transcription** — explicit setup downloads a Linux x64 whisper.cpp binary and tiny.en model into `.zetta/`; custom binaries/models can be supplied through environment variables. Transcription is real or reports an error.
- **MCP stdio server** — built with the official `@modelcontextprotocol/sdk`. Exposes 30 tools, 3 resources + 2 resource templates and 3 prompts for capabilities, recipes, workspace media analysis, projects, editing plans, validation, timeline setters, render jobs, progress/wait/cancel and finished output metadata. See [`docs/MCP.md`](docs/MCP.md).
- **Output library** — `/renders` and the Studio output shelf list finished local renders through `/api/renders`, stream MP4s with Range support at `/api/renders/<id>/file`, and allow deletion.
- **Honest marketing site** — `/` and `/styles` present all 12 live recipes and the real multi-source/MCP capability. Only the original five recipes have committed demo MP4s; the other seven show clearly labelled static recipe studies made from live defaults, not fake videos.

## Run it

Requires Node.js with npm. Linux x64 is the tested platform (the managed local Whisper download is Linux x64 glibc only).

```bash
npm install
npm run dev
```

- Marketing site: <http://localhost:3000>
- Styles catalogue: <http://localhost:3000/styles>
- Studio: <http://localhost:3000/studio> (deep links: `/studio?style=cinematic`)
- Output library: <http://localhost:3000/renders>

Production and checks:

```bash
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run test       # Vitest suite
npm run check      # lint + typecheck + test
```

MCP quick start:

```bash
# Recommended in terminals and documents; --silent keeps npm's banner off stdout.
npm run --silent mcp -- --workspace /absolute/path/to/footage --workspace /absolute/path/to/music

# Or launch directly (recommended in MCP client config):
./node_modules/.bin/tsx src/mcp/stdio.ts --workspace /absolute/path/to/footage
```

For MCP client configuration, tool/resource/prompt reference and the workspace security boundary, read [`docs/MCP.md`](docs/MCP.md).

## Studio workflow

1. **Import media** — choose or drop video, image and/or audio files. Single-video drafts preserve the original automatic single-clip flow. Adding more files or any image/audio creates a multi-source library and timeline automatically.
2. **Pick a recipe** — the 12 style cards switch typography, palette, phrase pacing, grade, camera motion, overlay language and procedural sound. Manual fine-tunes remain available in the look/output inspector.
3. **Shape the timeline (optional)** — in the Edit tab, trim or shorten clips, append stills and set durations, reorder/remove segments, choose transitions and fit, add image/video segments, and tune source volume. Add captions, titles, graphics and audio layers with explicit timings.
4. **Generate** — the project goes to `/api/render`. A single legacy video without a timeline uses `runLocalRender`; composition projects use `runUploadedProjectRender` → shared composition planner → local FFmpeg composition engine. You can cancel during render.
5. **Review and download** — finished files appear in the output shelf and `/renders`. The preview in the Studio is an approximate composition view; the rendered MP4 is the source of truth.

### Drafts and reloads

Draft project JSON is saved in browser `localStorage`. Imported file handles are intentionally **not** copied into browser storage and cannot be re-opened after reload. The Studio marks missing runtime files and provides a **Re-attach** control per asset in the Source panel; rendering is blocked until required files for the effective timeline are re-attached. MCP/host projects are different: they store workspace-relative paths in `<ZETTA_DATA_DIR>/projects` and re-resolve them against configured workspace roots.

## Recipes

All 12 are implemented in `src/features/styles/catalog.ts` and produce real ASS overlays, grade/camera settings and procedural sound beds.

| Recipe | Direction |
| --- | --- |
| Billboard | Oversized ember display type, lead captions, ember grade, procedural hits |
| Eclipse | Cobalt type slams, word-pop captions, marquee drift, deep sub hits |
| Layercut | Lime glass cards, checklist rows, index rail, editorial grid |
| Afterglow | Warm dusk serif pull-quote scenes, film grain, slow drift |
| Gridlock | Bone-paper brutalist grid, numbered cells, hard snaps |
| Documentary | Letterboxed archival framing, serif evidence captions, chapter stamps |
| Newsprint | Masthead, column rules, red-ink ticker captions, press hits |
| Sketchbook | Paper grid, tilted note cards, marker callouts |
| Cinematic | 2.39:1 scope bars, teal/amber grade, anamorphic title pushes |
| Retro | VHS scanlines, chroma-offset type, channel bugs |
| Explainer | Numbered step rail, diagram nodes, checklist callouts |
| Minimal | Whitespace, hairline rules, one quiet line |

### Demo availability

The five original recipes have committed real 8-second demo MP4s in `public/demos/` (see `public/demos/CREDITS.md`), rendered locally by the FFmpeg engine from silent Pexels stock footage with scripted demo copy and procedural sound. The seven newer recipes are live in the Studio but **do not have pre-rendered demo clips on this site**; their cards and `/styles` entries show labelled static recipe studies and link to open the recipe in Studio. No stock footage was added to hide missing capability.

## Local data, media and limits

- Default data directory: `./.zetta/` (override with `ZETTA_DATA_DIR` or MCP `--data-dir`).
  - `renders/` — completed MP4s and JSON records used by the output library
  - `projects/` — MCP/host projects (`p-…json`)
  - `models/`, `runtime/whisper/` — opt-in managed Whisper assets
  - `tmp/` — per-request upload and render work directories, removed after completion/cancel
- Uploaded files are streamed to temporary local files and cleaned up after the request. Render request limits: up to 64 media assets, 10 minutes output duration, 1 GB per file, 2 GB total upload.
- Project validation limits include 64 media assets, 80 timeline segments, 24 audio layers, 500 captions, 80 titles and 80 graphics.
- Supported extensions: video `mp4, mov, m4v, webm, mkv, avi`; image `jpg, jpeg, png, webp, bmp, gif`; audio `mp3, wav, m4a, aac, flac, ogg, opus, aiff`, subject to FFmpeg decoders.
- Output sizes follow the selected short edge (`1080p` or `720p`) and aspect ratio (`9:16`, `4:5`, `1:1`, `16:9`) at `30` or `60` fps. Output is H.264/AAC in MP4.
- MCP media access is restricted to explicitly configured workspace directories: canonical paths, `realpath` containment, traversal/absolute/backslash/NUL rejection, escaping symlinks rejected, unsupported files rejected. Browser uploads never use the workspace reader.
- FFmpeg calls are direct argument-array spawns (no shell), using the bundled binary unless `FFMPEG_PATH` is set.

Copy `.env.example` to `.env.local` to override `NEXT_PUBLIC_SITE_URL`, `ZETTA_DATA_DIR`, `FFMPEG_PATH`, `ZETTA_WORKSPACE_DIRS` or Whisper paths/settings.

## Verification

`npm run typecheck`, `npm run lint`, `npm test` and `npm run build` are the standard gates. The Vitest suite includes:

- shared validation/normalisation, effective timelines, editing-plan application and duration/transition grouping;
- composition planning, deterministic hashes, audio capping, captions/overlays and error paths;
- 12-style ASS overlays and 12 deterministic procedural WAV sound beds;
- workspace configuration, traversal/symlink containment and listing safety;
- an official MCP SDK client integration test covering tool/resource/prompt discovery, workspace media inspection/frames/scenes, project CRUD, plans/setters, validation, a **real local MP4 render**, cancellation and error paths.

The repository's verification map is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Browser Studio E2E and official-SDK MCP stdio smoke runs were exercised against the production build with local files generated through the bundled FFmpeg; final Studio and MCP MP4s were independently checked with FFmpeg metadata and full decode verification.

## Honest limitations and not-yet-built items

- **Payments and licensing are not connected.** Price cards are planned launch prices, not offers. Dodo Payments checkout, webhooks, licence issuance and device activation are unimplemented/planned.
- **No generative video/image synthesis or built-in LLM chat.** Zetta is a deterministic local editing/rendering platform plus an MCP server for an external AI client. Optional local Whisper is the only speech model shipped/configured here.
- **No background removal, matting, object tracking, face detection, semantic shot classification or automatic b-roll generation.** Scene boundaries use FFmpeg visual change detection; transcript timing comes from Whisper. There is no pretence of semantic understanding beyond those tools.
- **No cloud rendering, GPU path or background worker.** Composition renders are CPU-heavy; a multi-second 720p composition can take tens of seconds on a typical machine.
- **The Studio's composition preview is approximate** (source thumbnail/primary preview + timeline summary/overlays); exact cuts/compositing come from the real render.
- **Whisper setup is opt-in and platform-specific.** Managed download currently targets Linux x64 glibc; supply your own `WHISPER_BIN_PATH` / `WHISPER_MODEL_PATH` on other platforms. Transcription fails loudly when the runtime is missing or finds no speech.
- **MCP render job status is in-process.** Render files and records persist; live job snapshots/progress and the `render_list`/`zetta://renders/{jobId}` job registry reset when the MCP process restarts.
- **MCP output retrieval returns local metadata and an absolute local output path**, plus the local Studio library URL. It does not stream MP4 bytes over MCP.
- **Only five recipes have pre-rendered demo clips.** The other seven are live and render on demand; their static cards are labelled as recipe studies.

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system boundaries, data model, render pipeline, Studio/API/MCP flows, security, test map and limitations.
- [`docs/MCP.md`](docs/MCP.md) — MCP transport, CLI/env setup, client config, complete tool/resource/prompt catalogue, workflow, security and verification.
- [`public/demos/CREDITS.md`](public/demos/CREDITS.md) — demo stock footage and font credits.
