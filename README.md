# Zetta

**Set your words in lights.** Zetta is a local-first, AI-assisted editing tool for cinematic short-form video. Its first signature look, **Billboard**, sets oversized type behind the speaker with kinetic lead captions and a slow camera push.

This repository is the **Foundation 0.1** build with a working **local transcription** milestone. Import a talking-head clip in the Studio and it runs on-device Whisper (via CPU `whisper.cpp`), turns the real word timestamps into an editable Billboard phrase edit, and shows it in the live preview. The local FFmpeg render engine, MP4 export, speaker segmentation, MCP server, paid licensing and app downloads are still planned and labelled as such throughout the UI.

## Run it

```bash
npm install
npm run dev
```

- Landing page: <http://localhost:3000>
- Studio: <http://localhost:3000/studio>

```bash
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run test       # Vitest unit suite (10 files, 87 tests)
npm run check      # lint + typecheck + test
```

Copy `.env.example` to `.env.local` if you want to override `NEXT_PUBLIC_SITE_URL` or the local transcription paths and resources.

## Local transcription setup

Automatic transcription needs two local assets: the `whisper.cpp` CPU CLI and a GGML Whisper model. **Nothing is downloaded when the page loads or a clip is imported.** The Studio checks runtime availability only; a download starts only after an explicit click on **Download local speech tools** (or `POST /api/transcription/setup`).

- **Pinned managed engine:** `whisper.cpp` b5907 (`whisper-bin-ubuntu-x64.tar.gz`, 10,413,708 bytes, SHA-256 `a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd`).
- **Pinned managed model:** `ggml-tiny.en-q5_1.bin` (32,166,155 bytes, SHA-256 `c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b`).
- **Download size:** about 41 MB total (10.4 MB engine + 32.2 MB model). Sizes and SHA-256 digests are verified before anything is used.
- **Platform:** managed automatic setup supports **Linux x64 (glibc)** only. It is CPU-only and needs no CUDA/GPU. On macOS, Windows or other architectures, install `whisper-cli` yourself (on `PATH` or via `WHISPER_BIN_PATH`) and provide a GGML model via `WHISPER_MODEL_PATH`; the UI reports exactly what is missing and shows manual guidance.
- **Audio extraction:** bundled `ffmpeg-static` (FFmpeg 7.0.2) converts the clip to 16 kHz mono WAV for Whisper. Override with `FFMPEG_PATH` if needed. The bundled binary is also groundwork for the future render engine.
- **Processing is local:** the browser streams the clip to Zetta's local processing route on the same machine. Temporary job files under `.zetta/tmp/` are removed after success, failure or cancellation; the video is never persisted.
- **Measured footprint:** in local testing on a 4-core CPU, an 11-second 22-word JFK clip transcribed in roughly 5–14 s end-to-end depending on input/container, with `whisper-cli` peak RSS around 136 MB.

Managed files live in `./.zetta` by default (gitignored):

```text
.zetta/
├── models/ggml-tiny.en-q5_1.bin
├── runtime/whisper/whisper-bin-ubuntu-x64/   # whisper-cli + its shared libraries
└── tmp/                                      # per-job temp dirs, cleaned up after each job
```

Overrides (server-only; see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `ZETTA_DATA_DIR` | Data directory for models, engine and temp jobs (default `./.zetta`). |
| `WHISPER_BIN_PATH` | Use your own executable `whisper-cli` instead of the managed engine / `PATH` lookup. |
| `WHISPER_MODEL_PATH` | Use your own GGML model file instead of the managed `tiny.en-q5_1` model. |
| `FFMPEG_PATH` | Use a specific FFmpeg binary instead of the bundled `ffmpeg-static` build. |
| `WHISPER_LANGUAGE` | Language hint passed to Whisper (default `en`). |
| `WHISPER_THREADS` | CPU threads for Whisper (default `min(4, available cores)`). |

The managed model is English-only (`tiny.en-q5_1`). Other languages need an appropriate custom GGML model via `WHISPER_MODEL_PATH`.

Once the runtime is ready, importing a clip automatically starts transcription and shows real stage/progress updates. The generated transcript and any phrase edits are saved in this browser; re-importing the same file (matched by name, byte size and `lastModified`) reuses the saved transcript without re-transcribing.

## What actually works

- **Landing page** — responsive editorial layout with an animated Billboard style study (clearly labelled as a designed preview, not rendered footage), synced raw-vs-edited study, workflow, local-first architecture, build ledger with honest statuses, planned pricing and FAQ.
- **Studio local import** — choose or drag in an MP4/MOV/WebM clip; it plays straight from a browser object URL. No account, no cloud upload.
- **Automatic local transcription** — on-device CPU Whisper with word-level timestamps, FFmpeg audio extraction, NDJSON stage/progress streaming, cancellation, temp cleanup, honest missing-tool states, and specific errors (including `no-audio` for clips without an audio track and `no-speech` for silent audio). No simulated transcription or fake timings.
- **Generated transcript and phrases** — Whisper output feeds `planTranscriptPhrases` to build Billboard phrases from real speech pauses, sentence ends, a 5-word cap and a 3-second cap. In the **Phrases** tab the transcript is shown separately from the editable generated phrases; phrase captions and the oversized emphasis word can be overridden, individually reset or reset together. Generated phrases keep their original ids and speech timing.
- **Manual phrase sheet alternative** — one phrase per line with `*asterisks*` to pick the oversized word. Lines are spread evenly across the clip for preview only, and the sheet stays available alongside generated phrases as an explicit alternative.
- **Single source of truth** — `resolveStudioPhrases` drives the phrase editor, preview overlay and transport storyboard strip. Generated phrases win in auto mode (falling back to the manual sheet if there are none); manual mode uses the sheet.
- **Billboard recipe ownership** — typography, palette, output defaults and treatment metadata (`wordPlacement`, `captionPlacement`, `captionStyle`, `motion`) live in the versioned Billboard recipe in `src/features/styles/`. Studio controls are optional overrides on top of recipe defaults.
- **Planning core** — `planTranscriptPhrases`, `planScriptPhrases`, `applyPhraseEdits` and the deterministic timeline compiler (`compileTimelineSpec` with canonical JSON and 64-bit identity hash) are pure TypeScript with unit tests.
- **Studio controls** — typeface (Anton / Archivo Black / Instrument Serif), uppercase, word scale, five palette presets, custom hex colours, aspect ratio, resolution and frame rate with derived output dimensions.
- **Draft persistence** — settings, manual sheet, generated transcript, transcript source key, phrase edits and phrase mode are saved to this browser's localStorage (`zetta.studio.project.v1`) with validation and cross-tab sync. Video is never stored.
- **Preview and transport** — the Billboard study in 9:16, 4:5, 1:1 or 16:9; optional non-destructive “Type preview” overlay on a loaded clip following real phrase timing; clickable phrase strip that labels generated (speech-timed) vs manual (evenly timed) phrases and seeks to a phrase.
- **Planned output only** — the Output panel shows the real planned target dimensions/codecs and says “Planned output” / “Nothing has been rendered yet”; Export stays disabled.
- **Honest error/empty states** — non-video/empty files are rejected without destroying the current clip; decode failures show an in-frame error card; missing runtime/model states never auto-download and preserve manual editing.

## What is not implemented yet

- **Rendering / Export** — no MP4 is produced and the Export button stays disabled (“Export MP4 · not connected”). Audio extraction uses FFmpeg, but timeline compositing, cuts, type-behind-speaker rendering, camera motion and audio mixing are not implemented.
- **Speaker segmentation** — there is no matte or foreground cutout yet; the preview uses a styled SVG silhouette/study composition.
- **Additional styles** — Layercut, Afterglow and Gridlock are visible as planned styles, not selectable.
- **MCP server / agent control** — command types and the planned tool catalog are in `src/features/automation/contracts.ts`; no endpoint is live.
- **Payments and licensing** — Dodo Payments checkout, webhooks and server-side licence activation are type-only boundaries (`src/features/commercial/contracts.ts`). Prices shown are planned launch prices; nothing is charged.
- **Desktop app downloads** — none exist.

## Verification

`npm run check` covers lint, strict TypeScript and **87 automated tests across 10 files**:

- pure `whisper-cli` JSON parser against a real JFK fixture and synthetic edge cases (control tokens, punctuation attachment, token-offset preference, fallback paths, malformed JSON);
- Billboards transcript/manual planners, user phrase overrides, caption/emphasis limits, recipe defaults/treatment ownership;
- transcript/phrase resolution, source keys, persistence normalisation and Studio transcription UI status model;
- runtime availability checks with temporary data dirs (no automatic artifact creation, exact managed model size, env overrides, invalid/missing assets);
- FFmpeg no-audio error classification and source filename sanitisation.

The end-to-end flow was also verified against a production build with a real local JFK speech clip (WebM and H.264/AAC MP4), a silent/audio-less clip, missing-runtime state, explicit UI setup, generated phrase edits and persistence, reload + same-file transcript reuse, manual sheet switching, and the production build. `npm run build` produces a clean build with `/api/transcription`, `/api/transcription/runtime` and `/api/transcription/setup` as dynamic routes.

## Project layout

```text
src/app/                              Routes: / (marketing), /studio, layout, design tokens
src/app/api/transcription/            Local processing routes: runtime (GET), setup (POST NDJSON), transcribe (POST NDJSON)
src/components/marketing/             Landing page sections
src/components/ui/                    Shared Button, Badge, Container, SegmentedControl, Toggle
src/features/studio/                  Studio store, types, hooks, phrase resolution, transcription UI model, components, preview composition (+ tests)
src/features/processing/              Browser/server contracts, pure whisper JSON parser, real fixture (+ tests)
src/features/styles/                  Versioned Billboard recipe, defaults, script/transcript planners, phrase edit overlays (+ tests)
src/features/rendering/               Contracts + deterministic timeline compiler/hash (+ tests)
src/server/local-processing/          Server-only runtime resolution, explicit verified provisioning, FFmpeg, whisper.cpp, process runner, transcription pipeline (+ tests)
src/features/automation/              Project command union + planned MCP tools
src/features/commercial/              Display-only plans + type-only Dodo/licence boundary
src/config/                           Site navigation and marketing copy
docs/ARCHITECTURE.md                  Full architecture, processing boundary, contracts, env vars and roadmap
```

The Studio stays a client app; media happens behind `src/server/local-processing/` and the `/api/transcription*` routes. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the detailed boundary, engine choice, pinned checksums, data flow, UI separation, tests and next milestones (rendering/export, speaker segmentation, additional styles, project files, MCP, licensing).

## Reference and brand

The visual direction was informed by editorial video-tool sites (including [orionedits.com](https://orionedits.com/)) for layout discipline, but all Zetta copy, logo, palette, SVG artwork and code are original. No OrionEdits assets or source were used.
