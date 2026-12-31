# Zetta Architecture

This document describes the **Studio 0.2** build: a local-first, five-style short-form video studio with local Whisper transcription and a real single-pass FFmpeg MP4 renderer. Surfaces that are still planned (payments, MCP, installers) are labelled as such in the UI and below.

> **Rule of the build:** nothing pretends to be finished. Browser previews are labelled approximate; finished cuts are only shown from real render records backed by files in `.zetta/renders`.

## 1. Status at a glance

| Area | Status | Where |
| --- | --- | --- |
| Marketing site (`/`, `/styles`, `/renders`) | **Available** — real rendered demo MP4s, five-style catalog, workflow, local-first pipeline, build ledger, planned pricing, FAQ, local output library | `src/app/page.tsx`, `src/app/styles/page.tsx`, `src/app/renders/page.tsx`, `src/components/marketing/`, `src/config/` |
| Studio (`/studio`) shell | **Available** — 3-column desktop shell, stacked mobile, Space play/pause, `?style=<id>` deep link | `src/features/studio/components/StudioShell.tsx` |
| Local video import + preview | **Available** — file picker/drag-drop, object URL, metadata, play/seek/mute, validation/decode states | `SourcePanel.tsx`, `useLocalVideo.ts`, `usePlayback.ts` |
| Automatic local transcription | **Available (opt-in tools)** — CPU `whisper.cpp` + FFmpeg WAV extraction, real word timestamps, NDJSON stages/progress/cancel, temp cleanup, verified setup | `src/features/processing/`, `src/server/local-processing/`, `src/app/api/transcription/` |
| Five style recipes | **Available** — Billboard, Eclipse, Layercut, Afterglow, Gridlock each own defaults, phrasing plan, ASS treatment, grade/camera, sound | `src/features/styles/` |
| Local FFmpeg render engine | **Available** — source probe via `ffmpeg -i`, automatic dead-air cut plan, retimed phrases, single-pass FFmpeg graph, ASS burn-in, voice + procedural sound mix, H.264/AAC MP4, plan-hash cache | `src/server/local-processing/render/`, `src/features/rendering/ass.ts` |
| Render API + hook | **Available** — `POST /api/render` NDJSON stream, cancel, `useLocalRender`, output shelf, playback/download/delete | `src/app/api/render/`, `src/app/api/renders/`, `useLocalRender.ts`, `OutputShelf.tsx`, `RenderLibrary.tsx` |
| Browser preview compositions | **Available (approximate)** — distinct compositions for all five styles in `scene` and `overlay` variants | `src/features/studio/preview/` |
| Site demo videos | **Available (real renders)** — five 8s 720p MP4s + posters from Pexels stock footage + scripted copy + procedural sound | `public/demos/`, `src/config/demos.ts` |
| Speaker segmentation/matte | **Planned** — no foreground cutout; panels/gradients sit around type instead | — |
| MCP server for agents | **Planned** — type-only contracts, no server | `src/features/automation/contracts.ts` |
| Dodo checkout + licensing | **Planned** — display plans and type-only boundary, no payment/validation code | `src/features/commercial/` |
| Desktop app downloads | **Planned** — no installer artefacts | — |

## 2. Stack and commands

- **Next.js 16.5.3** (App Router, `cacheComponents`; routes call `await connection()` where needed, no `runtime` segment exports)
- **React 19.3**, strict **TypeScript 5**, **Tailwind CSS 4**, **Framer Motion 15**, **Lucide React**
- **Vitest 5** (`vitest.config.mts`)
- **`ffmpeg-static` 5.3.0** (FFmpeg 7.0.2) for audio extraction and the entire render pipeline
- **`whisper.cpp` b5907 CPU CLI** optionally downloaded on explicit request
- `next/font/google` for UI fonts; bundled OFL TTF files in `public/fonts/` for FFmpeg/libass burn-in

```bash
npm install
npm run dev
npm run build
npm run start
npm run lint
npm run typecheck
npm run test
npm run check
```

Environment variables: `NEXT_PUBLIC_SITE_URL`, `ZETTA_DATA_DIR` (default `./.zetta`), `FFMPEG_PATH`, `WHISPER_BIN_PATH`, `WHISPER_MODEL_PATH`, `WHISPER_LANGUAGE`, `WHISPER_THREADS`.

## 3. Directory responsibilities

```text
src/
├── app/
│   ├── page.tsx, styles/page.tsx, renders/page.tsx, studio/page.tsx
│   ├── layout.tsx, globals.css
│   └── api/
│       ├── transcription/route.ts, runtime/route.ts, setup/route.ts
│       ├── render/route.ts                 POST multipart clip + project → NDJSON stream
│       └── renders/route.ts, [id]/route.ts, [id]/file/route.ts
├── components/
│   ├── brand/, ui/
│   └── marketing/                          Navbar, Hero, StyleGallery, StatementReveal, LayersBand,
│                                           Workflow, LocalFirst, BuildStatus, Pricing, Faq, FinalCta, Footer
├── config/
│   ├── site.ts, marketing.ts, demos.ts
├── features/
│   ├── studio/
│   │   ├── types.ts, constants.ts, store.ts, phrases.ts, transcription-model.ts
│   │   ├── hooks/                          useLocalVideo, useLocalTranscription, useLocalRender, usePlayback, useFitDimensions
│   │   ├── preview/                        BillboardComposition, StyleComposition (all five styles), style study helpers
│   │   └── components/                     StudioShell, StudioTopbar, SourcePanel, InspectorPanel, PreviewStage,
│   │                                       OutputShelf, TransportBar, TranscriptionStatus, controls/*
│   ├── styles/
│   │   ├── catalog.ts                      STYLE_IDS, manifests, defaults, recipe registry, phrase planning
│   │   ├── planning.ts, billboard.ts, palettes.ts
│   ├── rendering/
│   │   ├── contracts.ts, timeline.ts, ass.ts
│   │   └── components/RenderLibrary.tsx
│   ├── processing/                         whisper-json parser, wire contracts, fixtures
│   ├── automation/contracts.ts             planned MCP only
│   └── commercial/                         display plans + planned licensing boundary
├── lib/utils.ts
└── server/local-processing/
    ├── paths.ts, ffmpeg.ts, runtime.ts, provision.ts, run-process.ts, stream-response.ts
    ├── transcribe.ts, whisper-cli.ts, model-catalog.ts
    └── render/
        ├── probe.ts                        parses `ffmpeg -i` banner (no ffprobe)
        ├── cut-plan.ts                     dead-air cut plan + phrase retiming
        ├── plan.ts                         project coercion, dimensions, cut map, final phrases, spec hash
        ├── sound.ts                        deterministic procedural stereo WAV
        ├── engine.ts                       single-pass FFmpeg graph + cache + record save
        └── library.ts                      safe IDs, metadata/MP4 read/list/delete
```

## 4. Routes

| Route | Notes |
| --- | --- |
| `/` | Home with real rendered hero stage + gallery of five demo MP4s. Hash anchors: `#styles`, `#workflow`, `#local-first`, `#roadmap`, `#pricing`, `#faq`. |
| `/styles` | Full style catalog with each real demo, recipe defaults, highlights, demo script and `/studio?style=<id>` CTA. |
| `/renders` | Client library page reading `/api/renders`: play, download and delete local renders. |
| `/studio` | Client shell in a server route; reads `?style=<id>` once on hydration and applies recipe defaults. |
| `POST /api/transcription` | Raw clip body, max 1 GiB, NDJSON stages/progress; `409` when runtime not ready. |
| `GET /api/transcription/runtime` | Runtime readiness only; never creates `.zetta` or downloads. |
| `POST /api/transcription/setup` | Explicit verified download/setup stream for pinned Whisper engine + model. |
| `POST /api/render` | Multipart `file` + JSON `project`. Streams NDJSON `stage`/`progress`/`complete`/`error`; aborting the request kills FFmpeg and removes temporary files. |
| `GET /api/renders` | Lists local render records (newest first). |
| `DELETE /api/renders/[id]` | Deletes metadata + MP4 after safe ID validation. |
| `GET /api/renders/[id]/file` | Streams MP4 with `Content-Type: video/mp4`, `Accept-Ranges`, `206` support. |

## 5. Studio architecture

### Draft and store

`StudioProject` (localStorage key `zetta.studio.project.v1`) holds name, `styleId`, typography, palette, output, transcript + source key, manual script, `phraseMode`, phrase edits, `overlayEnabled`, and `lastRender`. `store.ts` normalizes persisted data defensively: invalid fields fall back to the selected style's defaults, and `lastRender` is validated by `normalizeRenderRecord` before display. `applyStyleSelection` applies a style's typography/palette defaults and clears phrase edits while preserving source, transcript, name and output settings. The store syncs across tabs via `storage` events.

### Style recipes

`src/features/styles/catalog.ts` is the single source of truth: `STYLE_IDS`, `STYLE_CATALOG`, `STYLE_RECIPES`, `getStyleManifest`, `getStyleDefaults`, `planStylePhrases`. Each recipe carries:

- manifest metadata (version 2, tagline, description, bestFor, highlights, pacing note, treatment)
- defaults (typography, palette, 9:16 720p 30fps output)
- a deterministic `buildPhrases` planner over transcript words with style-specific max words/phrase, max phrase duration and pause split (`planning.ts`) plus `applyPhraseEdits`.

`src/features/rendering/timeline.ts` compiles a complete deterministic `TimelineSpec` with canonical JSON and FNV-1a identity hash (used by tests and shared contract); the render path uses `compileRenderPlan` in `server/local-processing/render/plan.ts`, which hashes the full render input with SHA-256.

### Phrase resolution

`resolveStudioPhrases(project, { hasClip, durationMs })` drives preview, transport, phrase editor and render planning. In `auto` mode generated transcript phrases win (with caption/emphasis overrides preserving ids/timing); manual phrases are fallback. In `manual` mode the scripted sheet drives everything. Manual phrases split lines evenly without speech-based cuts.

### Browser preview

`PreviewStage` fits the frame using `useFitDimensions` and renders:

1. **Style study** (no usable clip) — `StyleStudy` cycles four study phrases through the selected style's composition.
2. **Source preview** — local `<video>` with optional "Type preview" overlay, following active resolved phrases by playback time. All five styles have distinct browser compositions in `StyleComposition.tsx` (Billboard delegates to `BillboardComposition`).
3. **Finished cut view** — when a render record exists, a tab switches to the real MP4 (`<video controls src=/api/renders/id/file>`) with metadata and Download. Render completion switches to this view automatically.

Overlay labels state that browser preview is approximate. Render progress is streamed from `/api/render` with stage message, percentage and Cancel. The Studio also shows the `OutputShelf` below the stage with all local finished cuts.

### Controls

`SourcePanel`: import/drop/clear, transcription status, and five style radio cards. `InspectorPanel` ("Fine-tune") tabs: Type (font, uppercase, scale), Colour (presets/custom hex), Phrases (generated transcript + overrides, manual sheet, timing strip), Output (aspect/resolution/fps + Generate card). All inspector edits are optional overrides; style defaults look complete on their own.

## 6. Rendering pipeline

```text
uploaded clip → temp file → probe (`ffmpeg -i`)
  → compileRenderPlan:
       style recipe + project + source
       → dead-air cut plan (auto transcript mode) or full source
       → phrases retimed to edited clock
       → dimensions, output duration, SHA-256 specHash
  → cache check (.zetta/renders/<id>.mp4 + metadata matching specHash)
  → build ASS overlay (five style renderers, block-glyph shapes, no \p1)
  → synthesize procedural WAV bed (style-specific, phrase starts)
  → one FFmpeg command:
       trim/atrim + concat segments (if cut)
       → scale/crop/fps + setsar=1
       → fast eq grade + color/tint layers
       → scale/crop camera motion expression per style
       → ass burn-in (fontsdir=public/fonts) + setsar=1
       → mix original audio (if present) + loudness normalization + sound bed
       → libx264 yuv420p + AAC 48k + faststart
  → save record JSON + MP4 atomically → NDJSON complete event
```

Important implementation details:

- `probe.ts` parses FFmpeg's banner because `ffmpeg-static` ships no `ffprobe`.
- `engine.ts` keeps the graph single-pass and uses fast `eq` grades; slower color filters (`colorbalance`, `colorchannelmixer`, `curves`, `lutrgb`) are intentionally avoided.
- `ass.ts` never emits ASS vector drawings; panels/bars use scaled JetBrains Mono `"█"` events through `AssBuilder.shape`. `pushEvent` deduplicates identical dialogue lines to prevent overlay stacking and ASS slowdown.
- `sound.ts` synthesizes a deterministic stereo 48 kHz 16-bit WAV per style (chords/pulses/ticks/hits) without stock music.
- Style defaults target 720p because local CPU rendering is expensive; 1080p remains user-selectable. Locally an 8s 720p demo renders in ~19–23s.
- Render IDs match `^r-[a-z0-9-]{6,64}$`; file routes reject invalid IDs to prevent traversal and stream with HTTP Range support.
- Render cache keys include project content, style/recipe version, source metadata, cut plan and retimed phrases. If a cached record's MP4 is missing, the render runs again.

### Demo assets

`public/demos/` holds five real rendered MP4s and posters generated by this engine from trimmed Pexels clips with scripted manual copy and procedural sound. `src/config/demos.ts` stores the exact scripts, credits, and measured output metadata shown on the website. `public/demos/CREDITS.md` documents provenance and font licenses.

## 7. Local-first and transcription boundary

- Browser preview uses object URLs only.
- Transcription and rendering POST the clip to Zetta's own local Next.js route on the same machine; temp files under `.zetta/tmp` are cleaned up.
- Whisper runtime/model downloads are explicit, pinned by URL/size/SHA-256 in `model-catalog.ts`, and stored under `.zetta/runtime` and `.zetta/models`. Managed setup supports Linux x64 glibc; overrides support custom local binaries/models.
- Finished MP4s live in `.zetta/renders` until the user deletes them via the Studio shelf or `/renders`.
- No cloud storage, accounts, analytics or paid AI APIs are used.

## 8. Planned boundaries (not implemented)

### MCP / agents

`src/features/automation/contracts.ts` describes a future MCP tool surface over the same project/render operations. No MCP server or endpoint exists.

### Payments and licensing

`src/features/commercial/plans.ts` is display-only: Foundation is the current free build; Lifetime/Monthly prices are planned launch prices with non-interactive status labels. `src/features/commercial/contracts.ts` sketches the future Dodo Payments server-side verification/activation boundary. No checkout, webhook, licence check or activation code exists.

### Desktop packaging

There are no installers or download links. The app currently runs as a local Next.js server.

## 9. Decisions and trade-offs

- **Automatic style-first UX with optional manual controls** — the primary action is Generate after picking a style; inspector controls are clearly secondary overrides.
- **Five distinct recipes, one renderer** — styles differ via data/planning/ASS/grade/sound parameters rather than forked pipelines.
- **Bundled FFmpeg, no ffprobe** — reproducible local runtime; probe parses the `ffmpeg -i` banner instead of requiring a second binary.
- **No ASS vector drawings** — librsvg/ASS drawing support is inconsistent across builds; block glyphs are deterministic and fast.
- **720p default** — local CPU rendering at 720p gives usable wait times (~3× realtime on a 4-core machine); 1080p remains available.
- **Honest demo provenance** — public demos are real engine renders from silent stock footage + scripted copy + procedural sound, disclosed on the site and in credits. Automatic speech transcription is verified separately via the local Whisper pipeline.
- **Deterministic sound synthesis** — avoids music licensing and keeps renders reproducible; trade-off is procedural beds rather than licensed music tracks.
- **Local output library instead of cloud exports** — MP4s and metadata persist on disk; no account or sync layer.
