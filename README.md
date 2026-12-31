# Zetta

**Set your words in lights.** Zetta is a local-first short-form video studio: import raw talking-head footage, choose one of five designed editing recipes, and render a finished, styled MP4 on your own machine.

Zetta Studio 0.2 ships five live recipes — **Billboard**, **Eclipse**, **Layercut**, **Afterglow** and **Gridlock** — plus local Whisper transcription, a real single-pass FFmpeg renderer, and a local output shelf with playback and download. It is deliberately automatic first: pick a style and Generate; manual type, colour, phrase and output controls are optional fine-tunes.

## Run it

```bash
npm install
npm run dev
```

- Marketing site: <http://localhost:3000>
- Five-style catalog: <http://localhost:3000/styles>
- Studio: <http://localhost:3000/studio> (deep links: `/studio?style=eclipse`)
- Local output library: <http://localhost:3000/renders>

```bash
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run test       # Vitest suite
npm run check      # lint + typecheck + test
```

Copy `.env.example` to `.env.local` if you want to override `NEXT_PUBLIC_SITE_URL`, `ZETTA_DATA_DIR`, `FFMPEG_PATH` or the local Whisper paths.

## What is live

### Five complete editing recipes

Every recipe has its own typography defaults, palette, phrase planner, cut pacing, ASS compositing, FFmpeg grade/camera treatment and procedural sound bed. They are defined once in `src/features/styles/` and consumed by the Studio picker, browser preview, render planner, renderer and marketing catalog.

| Style | Direction | Default look |
| --- | --- | --- |
| **Billboard** | Oversized word behind the speaker, lead caption, slow camera push | Anton · Ember |
| **Eclipse** | Cobalt slam type, serif accent, word-pop caption, drifting marquee | Archivo Black · Cobalt |
| **Layercut** | Editorial cards, checklist rows, index rail, serif pull word | Archivo Black · Lime |
| **Afterglow** | Warm letterboxed film look, full-frame serif pull quotes, calm captions | Instrument Serif · Dusk |
| **Gridlock** | Bone-paper brutalist grid, numbered cells, condensed type, hard cuts | Anton · Bone |

Defaults render 9:16 at 720p / 30 fps; 1080p, 4:5, 1:1, 16:9 and 60 fps are selectable. 720p is the default because rendering runs on local CPU.

### Automatic local workflow

1. **Import** — choose or drop a video. It previews from a browser object URL.
2. **Pick a style** — selecting a style applies its typography and palette defaults.
3. **Transcribe (optional but automatic for speech)** — after an explicit one-time tool download, local `whisper.cpp` + bundled FFmpeg extract word-level timestamps on your CPU. No transcript leaves the machine.
4. **Generate** — one local FFmpeg pass plans dead-air cuts from the transcript (or uses scripted manual copy), retimes phrases, frames/crops to the chosen aspect, applies fast color grading and camera motion, burns ASS typography/graphics and mixes a procedural sound bed with the source voice. Output is H.264/AAC MP4 saved under `.zetta/renders/` with JSON metadata.
5. **Watch, download, delete** — the finished MP4 plays in the Studio, appears on `/renders`, and can be downloaded or removed.

### Real rendered demos on the website

`public/demos/` contains five real 8-second 720p MP4s rendered by this engine, with poster frames. They use silent Pexels stock footage as input, scripted manual copy and procedural sound. They are not browser simulations. See `public/demos/CREDITS.md` for footage links and provenance.

### Honest states

- Browser preview is labelled approximate; only server-returned completed records backed by a real file appear as finished MP4s.
- Missing Whisper tools never auto-download; setup requires an explicit click and verifies pinned sizes and SHA-256 digests.
- The managed Whisper setup targets Linux x64 glibc; other platforms can provide `whisper-cli` and a GGML model via env vars.
- Payments, licence activation, an MCP server and app installers are **not implemented**. Pricing displays planned launch prices and non-interactive status notes; no checkout is connected.
- Speaker matte/segmentation is not implemented: oversized type is composited with block panels/masks and gradients rather than a foreground cutout.

## Local transcription setup

Automatic transcription needs two local assets: the `whisper.cpp` CPU CLI and a GGML model. Nothing is downloaded on page load or import; the Studio checks runtime availability and a download starts only after clicking **Download local speech tools** (or `POST /api/transcription/setup`).

- **Managed engine:** `whisper.cpp` b5907, `whisper-bin-ubuntu-x64.tar.gz`, 10,413,708 bytes.
- **Managed model:** `ggml-tiny.en-q5_1.bin`, 32,166,155 bytes.
- **About 41 MB total**, SHA-256 verified before use.
- **Linux x64 (glibc), CPU only.** On macOS, Windows or other architectures supply `whisper-cli` on `PATH` / `WHISPER_BIN_PATH` and a model via `WHISPER_MODEL_PATH`.
- Temporary job files live in `.zetta/tmp/` and are removed after success, failure or cancellation.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Metadata base URL. |
| `ZETTA_DATA_DIR` | Data directory for runtime, models, temp jobs and `renders/` (default `./.zetta`). |
| `WHISPER_BIN_PATH` | Custom `whisper-cli` executable. |
| `WHISPER_MODEL_PATH` | Custom GGML model file. |
| `FFMPEG_PATH` | Override the bundled `ffmpeg-static` binary. |
| `WHISPER_LANGUAGE` | Language hint (default `en`). |
| `WHISPER_THREADS` | CPU threads (default `min(4, cores)`). |

## Rendering details

- **Runtime:** bundled `ffmpeg-static` 7.0.2. `ffprobe` is not shipped; `probe.ts` parses `ffmpeg -i` banner output.
- **Single pass:** source trim/concat + framing + grade + camera motion + ASS burn-in + audio mix are combined into one FFmpeg graph.
- **Overlay:** ASS events built in `src/features/rendering/ass.ts`; all rectangles/panels use scaled JetBrains Mono `█` text events, never ASS vector drawing (`\p1`). Identical dialogue lines are deduplicated.
- **Sound:** `sound.ts` synthesizes a deterministic 48 kHz stereo WAV bed and phrase-synced hits/ticks per style; FFmpeg mixes it under source audio when present.
- **Cache:** compiled plans include a SHA-256 hash over style, project, source metadata, cut plan and retimed phrases; unchanged renders reuse the existing file.
- **Speed:** locally measured on a 4-core machine, an 8-second 720p render takes roughly 19–23 seconds. Longer clips and 1080p take proportionally longer.
- **API:** `POST /api/render` streams NDJSON stages/progress, `GET /api/renders` lists records, `GET/DELETE /api/renders/[id]` handles one record, and `GET /api/renders/[id]/file` streams the MP4 with Range/206 support.

## Not implemented yet

- MCP server / agent control (`src/features/automation/contracts.ts`, planned only).
- Dodo Payments checkout, subscriptions and server-side licence activation (`src/features/commercial/contracts.ts`, planned only).
- Desktop app packaging / installers.
- Speaker segmentation/matte cutout.
- Cloud sync/accounts (intentionally out of scope for the local-first build).

## Verification

```bash
npm run check
```

The Vitest suite covers transcription JSON parsing and runtime helpers, phrase planning/edits, five-style catalog invariants, deterministic timeline compilation, ASS generation with no `\p1` and dedupe, dead-air cut planning, render-plan hashing/coercion, WAV sound synthesis, render library validation, project normalization and style selection, and transcript UI state.

## Project layout

```text
src/
├── app/
│   ├── page.tsx, styles/page.tsx, renders/page.tsx, studio/page.tsx
│   ├── layout.tsx, globals.css
│   └── api/
│       ├── transcription/…          local Whisper runtime/setup/job routes
│       └── render/, renders/…       local FFmpeg render + output library
├── components/
│   ├── brand/, ui/                  logo, buttons, badges, primitives
│   └── marketing/                   Navbar, Hero, StyleGallery, Workflow, LocalFirst, BuildStatus, Pricing, FAQ, Footer
├── config/                          site nav, marketing copy/FAQ, real demo metadata
├── features/
│   ├── studio/                      store, types, constants, phrases, hooks, preview compositions, Studio components
│   ├── styles/                      five recipe manifests/defaults/planners + palettes
│   ├── rendering/                   contracts, deterministic timeline, ASS builder, render library UI
│   ├── processing/                  Whisper JSON parser + wire contracts
│   ├── automation/                  planned MCP contracts (no server)
│   └── commercial/                  display plans + planned licensing contracts
├── lib/utils.ts
└── server/local-processing/
    ├── ffmpeg.ts, runtime.ts, provision.ts, run-process.ts, transcribe.ts, stream-response.ts
    └── render/                      probe, cut-plan, plan, sound, engine, library
```

## Fonts and licenses

Bundled OFL font files and licence texts live in `public/fonts/`: Anton, Archivo Black, Instrument Sans, Instrument Serif and JetBrains Mono. Demo footage credits are in `public/demos/CREDITS.md`.
