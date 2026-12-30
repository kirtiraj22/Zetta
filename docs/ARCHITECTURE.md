# Zetta Architecture

This document describes the **Foundation 0.1** build and its working **local
transcription** milestone: how the code is organised, how the Studio and the
local speech pipeline are separated, the technical choices behind them, and the
boundaries still planned for rendering, MCP, licensing, payments and desktop
distribution.

> **Rule of the build:** nothing in the product pretends to be finished. Every
> available surface is real; everything else is labelled as a study, in
> development or planned.

## 1. Status at a glance

| Area | Status | Where |
| --- | --- | --- |
| Marketing site (`/`) | **Available** — editorial hero, style study, workflow, local pipeline, build ledger, pricing, FAQ | `src/app/page.tsx`, `src/components/marketing/`, `src/config/marketing.ts` |
| Studio (`/studio`) shell | **Available** — 3-column desktop shell, stacked mobile layout, Space play/pause | `src/features/studio/components/StudioShell.tsx` |
| Local video import + preview | **Available** — file picker / drag-and-drop, object URL, metadata, play/seek/mute, invalid-file and decode-error states | `SourcePanel.tsx`, `useLocalVideo.ts`, `usePlayback.ts` |
| Automatic local transcription | **Available (opt-in tools)** — CPU `whisper.cpp` + bundled FFmpeg audio extraction, real word timestamps, NDJSON stages/progress/cancel, temp cleanup, no-audio/no-speech errors, explicit verified setup, env overrides | `src/features/processing/`, `src/server/local-processing/`, `src/app/api/transcription/`, `hooks/useLocalTranscription.ts` |
| Generated transcript + editable phrases | **Available** — transcript saved separately from generated phrases; real speech timing via `planTranscriptPhrases`; caption and emphasis overrides keep ids/timing; reset/reuse per source | `features/studio/phrases.ts`, `styles/billboard.ts`, `store.ts`, `controls/PhrasesControls.tsx` |
| Manual phrase sheet | **Available** — one phrase per line, `*asterisk*` emphasis or strongest-word pick, evenly timed across the clip for preview only; kept as explicit alternative | `styles/billboard.ts`, `controls/PhrasesControls.tsx` |
| Billboard recipe | **Available** — versioned `StyleRecipe` owns structured defaults and treatment metadata; Studio controls are optional overrides; future styles remain sketches | `src/features/styles/` |
| Deterministic timeline compiler | **Available** — `compileTimelineSpec`, canonical JSON and 64-bit identity hash; pure TypeScript, unit-tested | `src/features/rendering/timeline.ts` |
| Draft persistence | **Available** — localStorage (`zetta.studio.project.v1`), schema-normalised settings, script, transcript, source key, phrase edits and mode | `store.ts`, `types.ts`, `constants.ts` |
| Concept type overlay on local clip | **Preview only** — non-destructive HTML overlay driven by resolved generated/manual phrases (built-in study loop when there are no phrases); not encoded into video | `PreviewStage.tsx`, `BillboardComposition.tsx` |
| Export | **Not connected** — output target is real and labelled “Planned output” / “Nothing has been rendered yet”; Export button disabled | `controls/OutputControls.tsx` |
| Local FFmpeg render engine | **In development** — FFmpeg is bundled and used for audio extraction, but there is no source probe, compositing, cut list, audio mix or MP4 writer | `src/features/rendering/contracts.ts` |
| Speaker segmentation | **Planned** — no matte/foreground cutout; preview uses a styled SVG silhouette | — |
| MCP server for agents | **Planned** — tool catalog and command types defined, no server | `src/features/automation/contracts.ts` |
| Dodo checkout + licensing | **Planned** — type-only boundary, no payment or validation code | `src/features/commercial/contracts.ts` |
| App downloads | **Planned** — no download links or installer artefacts exist | — |

## 2. Stack and commands

- **Next.js 16.5.3** (App Router, `cacheComponents`, `partialPrefetching`, Turbopack CSS loader)
- **React 19.3**, **strict TypeScript 5**
- **Tailwind CSS 4** (design tokens declared in `@theme` in `src/app/globals.css`)
- **Framer Motion 15** for motion; **Lucide React** for icons
- **Vitest 5** for deterministic tests (`vitest.config.mts`)
- **`ffmpeg-static` 5.3.0** (bundled FFmpeg 7.0.2) for local audio extraction; externalised via `serverExternalPackages` in `next.config.ts`
- **`whisper.cpp` b5907 CPU CLI** downloaded at runtime on explicit request (not an npm dependency)
- `next/font/google` loads Instrument Sans, Instrument Serif, JetBrains Mono, Anton and Archivo Black as CSS variables

```bash
npm install
npm run dev        # http://localhost:3000  (Studio: /studio)
npm run build
npm run start
npm run lint
npm run typecheck  # tsc --noEmit
npm run test       # Vitest suite (node environment)
npm run check      # lint + typecheck + test
```

Environment variables read today:

- `NEXT_PUBLIC_SITE_URL` — metadata base (default `http://localhost:3000`).
- Local transcription overrides (server-only): `ZETTA_DATA_DIR`, `WHISPER_BIN_PATH`, `WHISPER_MODEL_PATH`, `FFMPEG_PATH`, `WHISPER_LANGUAGE`, `WHISPER_THREADS`. See `.env.example` and section 6.4.

All other variables in `.env.example` are reserved for the planned commercial /
desktop / MCP work and are not read by this build.

Automated tests use **Vitest 5** (`vitest.config.mts`, alias `@` → `src`, Node
environment). The suite has **10 test files / 87 tests** covering:

- `whisper-cli` full-JSON parsing against a real JFK fixture plus synthetic edge
  cases (control tokens, punctuation attachment, token-offset preference,
  fallback timing, sentence/pause grouping, malformed JSON);
- Billboard manual/transcript planning, caption and emphasis limits, phrase
  override application, recipe defaults/treatment ownership;
- Studio transcript/phrase resolution, source keys, draft normalisation with
  transcript/edit fields, and the transcription UI state model;
- runtime asset resolution with temporary data directories (no implicit artifact
  creation, exact managed model size, env overrides, invalid/truncated/missing
  assets);
- FFmpeg no-audio error classification and source filename sanitisation.

The end-to-end flow was also exercised against a production build with a real
local JFK speech clip (WebM and H.264/AAC MP4), an audio-less clip, missing
runtime state, explicit UI setup, generated phrase editing and persistence,
reload plus same-file transcript reuse, manual-sheet switching and the planned
output panel. Setup downloads are intentionally not part of the unit suite.

## 3. Directory responsibilities

```text
src/
├── app/
│   ├── layout.tsx, globals.css, icon.svg, page.tsx, studio/page.tsx
│   └── api/transcription/
│       ├── route.ts                 POST raw clip body → NDJSON transcription stream
│       ├── runtime/route.ts         GET runtime status (no downloads)
│       └── setup/route.ts           POST NDJSON explicit verified setup stream
├── components/
│   ├── brand/Logo.tsx
│   ├── ui/                          Button/ButtonLink, Badge, Container, SectionLabel, SegmentedControl, Toggle
│   └── marketing/                   Landing page sections
├── config/
│   ├── site.ts                      Site name/version, navigation and footer links
│   └── marketing.ts                 FAQ, workflow steps, build ledger copy
├── features/
│   ├── studio/
│   │   ├── types.ts                 StudioProject, TranscriptSource, PhraseEdit, settings types
│   │   ├── constants.ts             Presets, fonts, aspect options, output dimensions, defaults
│   │   ├── store.ts                 localStorage external store, normalization, actions
│   │   ├── phrases.ts               resolveStudioPhrases, source key, transcript text helpers
│   │   ├── transcription-model.ts   pure browser UI model for transcript/runtime/job/setup states
│   │   ├── hooks/                   useLocalVideo, useLocalTranscription, usePlayback, useFitDimensions
│   │   ├── preview/                 BillboardComposition, BillboardStudy, SpeakerSilhouette, colour maths, useStudyCycle
│   │   └── components/              StudioShell, StudioTopbar, SourcePanel, InspectorPanel, PreviewStage,
│   │                                TransportBar, TranscriptionStatus, controls/{Type,Color,Phrases,Output}Controls
│   ├── processing/
│   │   ├── contracts.ts             Browser/server wire + asset status contracts (type-only)
│   │   ├── whisper-json.ts          Pure parser for whisper-cli --output-json-full (token offsets → Transcript)
│   │   ├── whisper-json.test.ts     Real JFK fixture + synthetic parser tests
│   │   └── __fixtures__/jfk.whisper.json
│   ├── styles/
│   │   ├── palettes.ts              Palette presets (recipe defaults reference these)
│   │   ├── billboard.ts             Versioned recipe, defaults, treatment, planners, phrase edits
│   │   └── index.ts                 Style recipe registry
│   ├── rendering/
│   │   ├── contracts.ts             Transcript, TimelineSpec, RenderEngine, StyleRecipe contracts
│   │   └── timeline.ts              Deterministic compiler, phrase lookup, canonical JSON + hash
│   ├── automation/contracts.ts      ProjectCommand union + planned MCP tool catalog
│   └── commercial/                  Display-only plans + type-only Dodo/licence boundary
├── lib/utils.ts
└── server/local-processing/         Server-only local processing (never imported by client components)
    ├── paths.ts                     ZETTA_DATA_DIR resolution + managed layout
    ├── model-catalog.ts             Pinned engine/model URLs, byte sizes, SHA-256 digests, labels
    ├── runtime.ts                   Filesystem/env resolution of ffmpeg, whisper binary/model, platform support
    ├── provision.ts                 Explicit download/verify/extract/setup stream + concurrent-setup guard
    ├── run-process.ts               Shell-free child process runner, bounded output, abort/kill stages
    ├── ffmpeg.ts                    Bundled/env FFmpeg resolution, WAV extraction, no-audio classification
    ├── whisper-cli.ts               whisper.cpp invocation, progress parsing, JSON read
    ├── transcribe.ts                Raw body → temp → FFmpeg WAV → whisper.cpp → cleanup
    └── stream-response.ts           Shared NDJSON ReadableStream helper
```

Presentation stays in `components/marketing` and `features/studio/components`.
Copy and configuration live in `config/` or `features/*/constants.ts`. State and
persistence live in `store.ts`; media lifecycle lives in `hooks/`. Pure planning,
parsing and compilation modules have colocated `*.test.ts` files. The local
processing boundary is server-only; browser code talks to it through typed
contracts and fetch streams.

## 4. Routes

| Route | Rendering | Notes |
| --- | --- | --- |
| `/` | Server Components + client islands | Sections use hash ids: `#billboard`, `#workflow`, `#local-first`, `#roadmap`, `#pricing`, `#faq`. |
| `/studio` | Client shell inside a server route | Draft loads through `useSyncExternalStore`; no runtime APIs run during prerender. |
| `GET /api/transcription/runtime` | Dynamic Node route | Calls `await connection()` (required because `cacheComponents` forbids route `runtime` segment config), returns `LocalTranscriptionRuntimeStatus` with `Cache-Control: no-store`. Never creates `.zetta` or downloads. |
| `POST /api/transcription/setup` | Dynamic Node route | Returns an NDJSON stream. Downloads and verifies only missing pinned assets after explicit request. Refuses automatic setup when a non-download issue exists or another setup is running. |
| `POST /api/transcription` | Dynamic Node route | Accepts the raw clip body (max 1 GiB) with URI-encoded `x-zetta-filename`; returns `409 runtime-not-ready` or `413 source-too-large` JSON, otherwise a 200 NDJSON stream of `stage`, `progress`, `complete` or `error` events. |

`html { scroll-behavior: smooth; scroll-padding-top: 6.5rem; }` handles anchor
offset for the fixed header. `prefers-reduced-motion` disables smooth scrolling
and CSS animations, and Framer Motion components check `useReducedMotion()`.

## 5. Design system

Tokens are declared once in `src/app/globals.css` (`@theme`) and consumed as
Tailwind utilities (`bg-paper`, `text-ink`, `border-line`, …).

| Token group | Values | Role |
| --- | --- | --- |
| Surfaces | `paper #f5f2ec`, `paper-soft #faf8f4`, `paper-deep #ebe6dc`, `card #ffffff` | Warm editorial page background and panels |
| Ink | `ink #0c0c0d`, `ink-soft #2c2a27`, `muted #6f6b64`, `faint #9b968d` | Type hierarchy |
| Night | `night #09090a`, `night-2 #121214`, `night-3 #1a1a1d`, `night-line #26262a` | Cinema stage cards, preview frames, Studio output summary |
| Lines | `line #e1dcd2`, `line-strong #cfc9bd` | Hairline borders |
| Accent | `accent #ff4a1f`, `accent-deep #c9320e`, `accent-soft #ffe4da` | Single signal colour — calls to action, markers, active states |
| Support | `positive`, `positive-soft`, `warning`, `warning-soft` | Status badges |
| Radii | `radius-card 28px`, `radius-panel 20px` | Cards and panels |
| Motion | `ease-out-expo` + named CSS animations | Entrance, marquee, pipeline pulse |

Fonts: Instrument Sans for UI/headlines, Instrument Serif italic for editorial
emphasis, JetBrains Mono for labels and timecodes, Anton and Archivo Black for
the Billboard study and Studio type specimens. Shared utilities include
`.shell`, `.grain`, `.paper-grain`, `.bg-blueprint`, `.marquee-track`,
`.pipeline-pulse`, `.studio-scroll`, `.zetta-range`, `.zetta-color`.

Accessibility patterns: visible `:focus-visible` outline; 44px-ish hit targets on
primary actions; semantic buttons, fieldsets/legends, `role="tablist"` + arrow
key navigation in the inspector, `role="switch"` toggles, native range inputs,
live status on the save indicator, alerts on errors, decorative stage elements
`aria-hidden`, reduced-motion support.

## 6. Studio architecture

### 6.1 Draft model

`StudioProject` (`src/features/studio/types.ts`) is the single persisted
editable object:

```json
{
  "version": 1,
  "name": "Untitled short",
  "styleId": "billboard",
  "typography": { "fontId": "anton", "uppercase": true, "scale": 1 },
  "palette": {
    "presetId": "ember",
    "background": "#1a100d",
    "foreground": "#f7f0e4",
    "accent": "#ff5a2a"
  },
  "output": { "aspect": "9:16", "resolution": "1080p", "fps": 30, "container": "mp4" },
  "overlayEnabled": true,
  "script": "Manual line one\nManual line two",
  "transcript": {
    "language": "en",
    "model": "tiny.en-q5_1",
    "segments": [
      { "id": "segment-01", "text": "…", "startMs": 320, "endMs": 1920, "words": [] }
    ]
  },
  "transcriptSource": { "key": "clip.webm:699996:1700000000000", "fileName": "clip.webm" },
  "phraseEdits": {
    "phrase-01": { "text": "Edited caption", "emphasis": ["Edited"] }
  },
  "phraseMode": "auto"
}
```

- `script` is the manual phrase sheet — one phrase per line, capped at 1,200
  characters and 24 planned lines. It remains available as an explicit
  alternative to generated transcript phrases.
- `transcript` is the locally generated Whisper result and `transcriptSource`
  identifies the clip by `name:size:lastModified` so the saved transcript can
  be reused without re-transcribing when the same file is imported again.
- `phraseEdits` stores per-phrase overrides keyed by stable generated phrase id
  (`phrase-01`, …). Overrides only change caption text and/or emphasis; timing
  stays transcript-derived.
- `phraseMode` is `"auto"` (generated phrases, falling back to the manual sheet
  when no generated phrases exist) or `"manual"`.
- Video files and object URLs are never stored; only text/draft data is saved.

`DEFAULT_PROJECT` derives its typography, palette and output settings from the
Billboard recipe defaults (`BILLBOARD_DEFAULTS` / `BILLBOARD_RECIPE.manifest`),
so the editor and future renderer share one source of truth.

### 6.2 Store and persistence

`store.ts` is a tiny external store consumed with `useSyncExternalStore`:

- localStorage key `zetta.studio.project.v1`; video files are **never** stored.
- `normalizeProject(raw)` validates everything read back from storage: fonts,
  aspect, resolution, FPS, hex colours, scale range 0.8–1.2, name length,
  script newlines/length, and transcript-bound fields.
- `normalizeTranscript` trims/clamps words and segments, rejects negative or
  non-finite timing, caps stored data (800 segments / 4,000 words) and returns
  `null` if nothing usable remains. An invalid transcript clears
  `transcriptSource` and `phraseEdits` together.
- `normalizePhraseEdits` only accepts `phrase-<digits>` ids, caps entries at
  600, collapses/caps caption text at 96 characters, and dedupes/caps emphasis
  tokens at four.
- Palette `presetId` is derived from colours; editing any hex switches to
  `"custom"`.
- `persistProject` catches quota/security errors and sets `saveStatus` to
  `"unavailable"`, surfaced as “Not saved — browser storage blocked”.
- `hydrated` flips after mount so first paint uses defaults and storage is read
  on the client only; a `storage` listener syncs tabs.
- Actions: `setName`, `updateTypography`, `updatePalette`, `applyPalettePreset`,
  `updateOutput`, `setOverlayEnabled`, `setScript`, `applyTranscript`,
  `clearTranscript`, `setPhraseEdit`, `clearPhraseEdits`, `setPhraseMode`, and
  `resetProject`.

### 6.3 Local video lifecycle and import orchestration

`useLocalVideo` owns the single `File`, an object URL, metadata and error state:

- `selectFile(file)` rejects empty files and non-`video/*` MIME types while
  **keeping any existing clip** intact; accepted files create a new object URL
  and revoke the previous one.
- Metadata (`duration`, `width`, `height`) comes from the video element's
  `loadedmetadata` event.
- `handleVideoError` marks `playbackFailed`; the preview shows an in-frame error
  card with Remove.
- `clear()` revokes the URL and resets metadata/errors.

`StudioShell` orchestrates import with transcription:

1. On an accepted file it switches the inspector to **Phrases**.
2. It computes `videoSourceKey(file)` (`name:size:lastModified`).
3. If the draft already has a transcript with the same source key, it cancels any
   in-flight job, keeps the transcript/edits and enables the overlay — no
   processing is started.
4. Otherwise it clears transcript-bound state and calls `startForFile(file, key)`
   on `useLocalTranscription`.
5. On completion the generated transcript is applied, `phraseMode` becomes
   `"auto"` and the type overlay is enabled so the Billboard edit appears in the
   preview immediately.
6. Removing the video cancels an active job but retains a completed persisted
   transcript; resetting the draft cancels the job and resets the store.

`usePlayback` wraps `<video>` media events for play/pause, seek, mute and time
tracking. Space toggles video playback (or the style study when no clip is
loaded) unless focus is inside a control or editable field.

### 6.4 Local transcription boundary

Next.js Studio code never touches the filesystem or spawns processes itself.
The boundary is:

```text
Browser (client hook + contracts)
  useLocalTranscription ── fetch ──► /api/transcription/runtime     (GET status)
  useLocalTranscription ── fetch ──► /api/transcription/setup       (POST NDJSON, explicit)
  useLocalTranscription ── fetch ──► /api/transcription             (POST File, NDJSON)
        │                                   │
        │ typed stream events               │ server-only modules
        ▼                                   ▼
  transcription-model.ts              src/server/local-processing/
  Transcript / runtime / edits        runtime → provision → ffmpeg → whisper-cli → transcribe
  StudioProject (localStorage)                 │
                                     .zetta/models, .zetta/runtime, .zetta/tmp
```

#### Browser state model

`useLocalTranscription` owns runtime status (`runtime`, `runtimeLoading`,
`runtimeError`), the active job snapshot and setup snapshot. It:

- checks `/api/transcription/runtime` on mount and before starting a clip;
- streams the selected `File` as the raw POST body (with `x-zetta-filename`),
  consuming NDJSON stage/progress events;
- cancels by aborting the fetch and releasing the reader;
- keeps a pending file when runtime is not ready; after explicit setup succeeds
  it automatically starts transcription for that pending file;
- nulls the job when a clip is cleared/reset.

`buildTranscriptionUiModel` is a pure state projection (`transcription-model.ts`)
used by both the Source panel compact status and the Phrases panel card. It
reports `checking`, `needs-setup`, `idle`, `processing`, `complete`, `saved`
(transcript exists while no clip is loaded) and `error`, including whether the
saved transcript matches the current clip (`clipMatchesTranscript`), word count,
stage message, progress, error code/message and runtime issues. A job for the
current clip takes priority over saved transcript state; matching transcripts
report complete while a different clip is idle until processed.

`TranscriptionStatus.tsx` renders these states honestly: no fake progress,
explicit download size and destination for missing tools, stage/progress while
working, cancel, per-error messaging (including no-audio), saved-transcript
card and retry. The setup card hides automatic download when a blocking
platform/env issue exists and lists the actionable issue instead.

#### Processing pipeline (`POST /api/transcription`)

1. **Runtime gate** — `getTranscriptionRuntimeStatus()` must be ready; otherwise
   `409` with `{ error: { code: "runtime-not-ready", runtime } }`.
2. **Upload limit** — `MAX_SOURCE_BYTES = 1 GiB`, checked from content-length and
   while streaming. File name comes from the URI-decoded `x-zetta-filename`
   header, is reduced to a basename, control-stripped and capped at 160 chars;
   only a short alphanumeric extension (max 8 chars) is reused for the temp
   source name.
3. **Temp job** — create a unique `job-*` directory under `.zetta/tmp`; stream
   the raw body to a temp source file; always remove the job dir in `finally`
   (success, failure, cancel).
4. **Audio extraction** — call FFmpeg (`-vn -ac 1 -ar 16000 -c:a pcm_s16le`)
   with the bundled `ffmpeg-static` binary unless `FFMPEG_PATH` overrides it.
   No audio track is classified from the full bounded stderr/stdout, because
   FFmpeg's last line is only the generic `Invalid argument`; the real message
   is `Output file does not contain any stream`, mapped to `no-audio`.
5. **Whisper** — run `whisper-cli` from its own directory (so shared libraries
   resolve), shell-free, CPU-only: `-m model -f wav -l language -ml 1 -sow -ng -t
   threads -pp -ojf -of <prefix>`. Progress percentages are parsed from
   stdout/stderr and mapped into overall job progress.
6. **Parse** — read `<prefix>.json` and parse with pure
   `parseWhisperCliJson` (`src/features/processing/whisper-json.ts`). The parser
   prefers token-level offsets over segment offsets (segment ends can run ahead
   of the real word end), filters control tokens such as `[_BEG_]`/`[_TT_…]`,
   attaches punctuation-only entries to the previous word, averages token
   probabilities into normalized confidence, groups words into segments with a
   bounded fallback path for entries lacking tokens, and throws
   `WhisperTranscriptParseError` for malformed payloads. Real fixture output is
   `Transcript { language: "en", model: "tiny.en-q5_1", segments[].words[] }`
   with real millisecond word starts/ends.
7. **Complete** — if there are zero words emit `no-speech`; otherwise emit
   `complete` with the transcript and metadata (`elapsedMs`, `wordCount`,
   `model`, `language`, `sourceName`).

Stream events: `stage` (`preparing`, `extracting-audio`, `transcribing`,
`finalizing`), `progress` (0–1), `complete`, and `error` with codes
`runtime-not-ready`, `empty-source`, `source-too-large`,
`audio-extraction-failed`, `no-audio`, `transcription-failed`, `no-speech`,
`cancelled`, `unknown`. Client cancellation aborts the route signal; child
processes receive SIGTERM followed by SIGKILL after a grace period, and downloads
are aborted.

#### Runtime resolution and explicit setup

`getTranscriptionRuntimeStatus()` resolves, without writing or downloading:

- **FFmpeg**: `FFMPEG_PATH` if set, else the path exported by bundled
  `ffmpeg-static`. Missing/unusable values become `ffmpeg-unavailable` with
  `actionable: "env"` (override) or `"manual"`.
- **Whisper binary**: `WHISPER_BIN_PATH` executable → `source: "env"`; else the
  managed `.zetta/runtime/whisper/whisper-bin-ubuntu-x64/whisper-cli` when the
  platform is Linux x64 glibc → `source: "managed"`; else `whisper-cli` on
  `PATH` → `source: "path"`; otherwise missing/unsupported issue. Managed
  automatic installation is only supported on **Linux x64 with glibc** (checked
  via `process.report` runtime glibc version); other platforms get manual
  guidance and can use env/PATH overrides.
- **Whisper model**: `WHISPER_MODEL_PATH` (any readable non-empty file) →
  `source: "env"`, disabling automatic model download; otherwise the managed
  `.zetta/models/ggml-tiny.en-q5_1.bin` must match the pinned byte size exactly
  (truncated files are flagged `model-invalid` and re-downloadable).
- **Settings**: `WHISPER_LANGUAGE` (default `en`, validated `^[a-zA-Z-]{2,12}$`)
  and `WHISPER_THREADS` (default `min(4, available cores)`, bounded to available
  cores with a 16 cap).

Pinned managed assets (`model-catalog.ts`):

| Asset | Source | Bytes | SHA-256 |
| --- | --- | --- | --- |
| whisper.cpp 1.9.6 CPU engine (`whisper-bin-ubuntu-x64.tar.gz`, release `b5907`) | GitHub `ggml-org/whisper.cpp` | 10,413,708 | `a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd` |
| `ggml-tiny.en-q5_1.bin` | Hugging Face `ggerganov/whisper.cpp` | 32,166,155 | `c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b` |

`POST /api/transcription/setup` (`provision.ts`) is the only code path that
downloads. It:

- refuses with `setup-unavailable` if any runtime issue is not `download`
  actionable (unsupported platform, bad env path, unusable FFmpeg) or nothing is
  needed, and with `setup-in-progress` if a setup for the same data directory is
  already active;
- downloads each missing asset to a `.part` temp file with a size guard, exact
  expected byte count and SHA-256 verification, then deletes and atomically
  renames into place (any failure/cancel removes the partial file);
- extracts the engine archive into a staging dir via `tar`, verifies the
  `whisper-cli` executable, makes it executable and swaps the final directory;
- emits `progress` events (`engine`, `model`, `finishing`) with bytes/progress
  and a final `complete` with the refreshed runtime status; failure emits
  `error` with a refreshed runtime snapshot.

`.zetta/` layout (default, gitignored; override with `ZETTA_DATA_DIR`):

```text
.zetta/
├── models/ggml-tiny.en-q5_1.bin
├── runtime/whisper/whisper-bin-ubuntu-x64/   # whisper-cli + shared libraries
└── tmp/                                      # per-job dirs; empty after jobs finish
```

Adding `turbopackIgnore` comments around dynamic data/temp path construction
keeps the Next production build clean. Route segment `runtime = "nodejs"` config
is not used because Next 16 `cacheComponents` forbids it; Node route handlers are
dynamic and the GET route uses `await connection()`.

### 6.5 Preview rendering

`PreviewStage` fits a frame to the selected aspect ratio using
`useFitDimensions` (ResizeObserver on the available stage). Two modes:

1. **Style study** (no usable clip): `BillboardStudy` cycles four phrases every
   2.8 s and renders `BillboardComposition` in `scene` mode — backdrop gradients,
   oversized word behind a removable SVG `SpeakerSilhouette`, lead caption pill,
   chrome and registration marks.
2. **Source preview** (clip loaded): `<video>` with `object-fit: cover`; the
   optional “Type preview” toggle layers the same composition in `overlay` mode
   on top with a clear “preview only” badge. When resolved phrases exist
   (generated transcript or manual sheet), the overlay follows the phrase active
   at `currentTime` and labels its source (“Generated phrases overlay” or
   “Manual phrases overlay”); without phrases it falls back to the built-in
   style study loop. During transcript silence gaps `findPhraseAt` returns
   `null` and the overlay hides; it holds the first phrase during lead-in and
   the last through the tail. The transport bar shows a clickable phrase strip
   for the resolved sheet, labels generated vs manual timing and seeks to the
   selected phrase. Long captions truncate with an ellipsis and long oversized
   words shrink inside the frame.

`BillboardComposition` sizes typography with container query units (`cqw`/`cqh`)
so it scales with any frame, caps word height in landscape/square frames and
keeps the speaker at 9:16 proportions (`min(100%, 56.25cqh)`). Colours derive
from the draft palette via `preview/color.ts`. `prefers-reduced-motion` stops
cycling/motion.

### 6.6 Output settings

`constants.ts` defines aspect options (9:16, 4:5, 1:1, 16:9), resolution tiers
(1080p, 720p), frame rates (30, 60) and `getOutputDimensions()` — short edge is
1080/720, long edge follows the ratio and rounds to even for H.264. The Output
panel displays the resulting pixel dimensions and planned codecs under “Planned
output”, with an explicit “Nothing has been rendered yet” notice. The Export
button is disabled (“Export MP4 · not connected”). No fake progress or
placeholder downloads.

### 6.7 Phrase resolution, recipe ownership and editing

The **Phrases** inspector tab separates:

1. **Local transcription** status/card (runtime, setup, progress, errors, or
   “Transcript generated” / “Saved transcript”).
2. **Generated transcript** read-only pane when a transcript exists, showing the
   real word count and transcript text.
3. **Phrase source** toggle when a transcript exists: **Generated phrases**
   (`auto`) vs **Manual sheet**.
4. **Generated phrases** editor: one row per generated phrase with real start
   time, editable caption input, emphasis token chips (max four tokens), an
   “Edited” badge when overridden, per-phrase reset, and a “Reset N edit(s)”
   action. Selecting a row/phrase seeks the video. Edits update caption/word in
   the live preview immediately.
5. **Manual phrase sheet** textarea (alternative or fallback), with example
   loading, line counter and “Planned manual phrases” preview.
6. **Planned output** summary card.

`resolveStudioPhrases(project, { hasClip, durationMs })` is the single source of
truth used by the preview, transport strip and editor:

- Generated base phrases: `planTranscriptPhrases(transcript, durationMs)`.
- Overrides: `applyPhraseEdits(base, project.phraseEdits)` maps each generated
  phrase, preserving `id`, `startMs` and `endMs`; valid caption edits replace
  the caption, invalid/empty edits fall back to generated text, emphasis values
  are validated against visible caption tokens and capped at four; choosing a
  new oversized word recomputes `word` via `chooseLeadWord`. Base phrases are
  never mutated.
- Manual phrases: `planScriptPhrases(script, durationMs)` splits lines evenly
  (or plans words without timing when no clip duration is known).
- In `auto` mode generated phrases win if present; otherwise manual phrases are
  used as fallback. In `manual` mode only the manual sheet drives preview. The
  result also reports `source` (`"generated" | "manual" | null`) and `editCount`.

`src/features/styles/billboard.ts` implements the deterministic Billboard
recipe (`version: 1`, `status: "live"`) and owns:

- **Limits/defaults**: `MAX_SCRIPT_CHARS = 1200`, `MAX_SCRIPT_PHRASES = 24`,
  `MAX_CAPTION_CHARS = 96`, `MAX_EMPHASIS_WORDS = 4`, `BILLBOARD_DEFAULTS`
  (typography/palette/output), recipe manifest defaults and treatment metadata:
  `wordPlacement: "behind-speaker-center"`, `captionPlacement: "lower-edge"`,
  `captionStyle: "lead-line"`, `motion: "slow-camera-push"`.
- **Script planning** (`planScriptPhrases`): one non-empty line → one phrase,
  evenly split across duration. Oversized word prefers longest `*emphasised*`
  token present in the caption; otherwise longest non-stop word (ties earliest);
  falls back to longest token when all are stop words. Captions collapse
  whitespace and truncate to 96 chars with an ellipsis. Empty/punctuation-only
  lines are skipped. Manual timings are explicitly a preview approximation.
- **Transcript planning** (`planTranscriptPhrases`): flattens word-level
  transcript timings (distributes segment duration evenly only if a segment has
  no word timings), clamps to source duration, and closes phrases on
  sentence-ending words, five words, three seconds, or a pause > 700 ms. Phrase
  captions keep punctuation attached cleanly, ignore punctuation-only tokens and
  preserve real speech timestamps.
- **Phrase edits** (`applyPhraseEdits`, `extractCaptionTokens`) as described
  above.
- **Recipe contract** (`BILLBOARD_RECIPE.buildPhrases`): plans transcript
  phrases and applies `project.phraseEdits`, so future renderers get the same
  resolved phrases by calling the recipe.

`src/features/rendering/timeline.ts` compiles a draft, source descriptor,
recipe and phrase list into a `TimelineSpec` via `compileTimelineSpec`. It
derives output dimensions/codecs with `buildTimelineOutput`, clones/sorts
phrases, serialises via `canonicalJson` (recursively sorted object keys), and
computes a 16-hex-character identity hash from two independent 32-bit FNV-1a
lanes over UTF-8 bytes. The hash is deterministic across browser and Node and
changes when any meaningful input changes; it is a cache/identity key, not a
cryptographic signature. `planTimelineFromTranscript` combines recipe phrase
planning and compilation.

All of this is pure and unit-tested. Generated phrases use real speech timing
from local transcription; manual sheet timings and the HTML preview remain
explicit previews, not rendered video.

## 7. Local processing boundary and future rendering engine

The deterministic planning half is implemented and the audio/transcription half
of the local pipeline is now live. The rendering half is still specified by
contracts in `src/features/rendering/contracts.ts`.

Current pipeline:

```text
local file (user-selected)
  │
  ├─ browser preview (<video> object URL)                                 [available]
  ├─ local transcription boundary:
  │    FFmpeg → 16 kHz mono WAV → whisper.cpp CPU → parse JSON            [available]
  │    → Transcript { segments[].words[] with real ms timings }
  ├─ resolveStudioPhrases / StyleRecipe.buildPhrases()                    [available]
  │    → TimelinePhrase[] (generated + overrides, or manual sheet)
  ├─ compileTimelineSpec()                                                [available]
  │    → TimelineSpec (deterministic, hashed)
  └─ RenderEngine.plan()/render() → FFmpeg graph → MP4 (H.264 + AAC)      [planned]
```

What exists today for local media: shell-free process runner with bounded
output, abort and SIGTERM/SIGKILL escalation; FFmpeg resolution/extraction; WAV
conversion; whisper.cpp invocation; temp workspace cleanup; raw 1 GiB capped
upload streaming; NDJSON progress streaming. **Not implemented:** source probe
(fps/streams/rotation beyond browser metadata), cut-list execution, subtitle/type
burn-in, matte/segmentation, camera motion, audio mix/normalisation, MP4 muxing
or export downloads. The FFmpeg binary and process runner are deliberate
groundwork for that renderer.

The intended engine topology can be a **desktop host** (Tauri/Electron or a
small local daemon) that owns filesystem/process access with the Next.js Studio
as UI, or the current co-located Node server route handlers extended with
render endpoints. Because Studio talks only through `/api/transcription*` and
typed contracts, the `src/server/local-processing/` modules can move behind a
local host boundary without rewriting the Studio store or planning core.

### 7.1 Rendering pipeline (planned)

1. **Source registration** — `SourceDescriptor` records local path/file name,
   size, MIME, dimensions and duration; the browser never uploads to a cloud
   service. Future render/probe will need path or temp upload handling.
2. **Transcription** — implemented as above; the current Studio caches the
   generated transcript in the browser draft keyed by file identity. Future
   project files can cache by content/source hash on disk.
3. **Phrase planning** — implemented: `planTranscriptPhrases` +
   `applyPhraseEdits` / manual sheet; `BillboardRecipe.buildPhrases` exposes the
   same result through the recipe contract.
4. **Timeline spec** — implemented: `compileTimelineSpec` with canonical JSON
   and stable hash; the hash keys render caching and lets the UI reject a
   `RenderResult` belonging to another spec.
5. **Render** — FFmpeg will composite in layers:
   - **Cut**: source trim/concat mapped to phrase in/out points.
   - **Type**: oversized word behind subject (subject matte via segmentation/
     foreground cutout), lead caption pill, accents.
   - **Motion**: slow camera push/pan per phrase, word entrance/exit.
   - **Camera**: framing and safe-area transforms per aspect ratio.
   - **Sound**: source audio, loudness normalisation, optional duck/music bed.
6. **Mux + verify** — H.264/AAC MP4 at requested dimensions/FPS, then
   `RenderResult` with output path, duration, size and `specHash`.

`RenderEngine` exposes `capabilities()`, `plan()` and `render()` with progress
callbacks (`RenderStage` + 0–1 progress) and an `AbortSignal` for cancellation.
The UI should only show a completed download when a `completed` result is
returned with a real local output path. Changing one word can invalidate only
the affected phrase segment while reusing untouched cached segments.

### 7.2 Style recipes

A look is data + deterministic planning code, not a pile of presets. The first
recipe is **Billboard** (`src/features/styles/billboard.ts`, version 1,
`status: "live"`): its manifest carries structured defaults and treatment
metadata, and `buildPhrases` implements transcript phrase planning with project
overrides. `src/features/styles/index.ts` exports `STYLE_RECIPES` and
`getStyleRecipe`. `src/features/studio/constants.ts` lists the next sketches —
**Layercut**, **Afterglow**, **Gridlock** — as non-interactive planned styles.
Adding a style means adding one recipe module, registering it, and reusing the
shared `RenderEngine` and typography/palette drafts; it must not fork the
renderer.

### 7.3 Preview vs render

The browser preview (style study, generated/manual phrase overlay and storyboard
strip) is a look-development approximation. Rendered output must come from the
engine. Preview badges/bottom labels say “preview only”; Output says “Planned
output” / “Nothing has been rendered yet” and Export is disabled. When the engine
lands, `OutputControls` swaps its disabled button for a real job request and
progress UI fed by `RenderProgress`; Studio can compile draft + transcript via
`compileTimelineSpec`, and the draft model needs no structural change.

## 8. MCP server and agent workflows (planned)

Contract: `src/features/automation/contracts.ts`.

- A local **MCP server** (stdio for desktop clients, optionally localhost HTTP
  with a token) exposes the tools listed in `PLANNED_MCP_TOOLS`:
  `project.get`, `project.apply`, `project.reset`, `source.import`,
  `transcript.get`, `timeline.plan`, `render.start`, `render.cancel`,
  `render.status`.
- All draft mutations should go through the shared `ProjectCommand` vocabulary
  so an agent and the Studio call the same project core. Add a
  `dispatchCommand` implementation to the store before wiring the server and
  validate commands with the same normalisation rules used for localStorage.
- Safety defaults: `source.import` only accepts a user-chosen path; mutating
  destructive/expensive tools (`project.reset`, `render.start`) require
  confirmation; `render.start` additionally requires an activated licence and
  an explicit output path; the server binds to loopback only.
- Example future flow: *“Make a 15 s 9:16 cut in Billboard from `take-04.mp4`,
  emphasise ‘launch’, render to `~/Desktop/short.mp4`”* → `source.import` →
  `transcript.get` → `project.apply` (output/style) → `timeline.plan` (agent
  reviews words) → `render.start` → `render.status` until complete.

No MCP endpoint is live in this repository.

## 9. Local project management (planned)

Today: one browser-local draft under `zetta.studio.project.v1`, including the
optional saved transcript and phrase overrides; clips are session-only object
URLs; the local processing data dir `.zetta/` holds managed engine/model assets
and temporary jobs only (it is gitignored and not a project file store).

Planned desktop project layout, owned by the local host and mirrored by the
Studio (distinct from the runtime data dir):

```text
MyShort.zetta/
├── project.json        # StudioProject + schema version (migratable)
├── media/
│   └── source.mp4      # copied or referenced with user consent
├── cache/
│   ├── probe.json
│   └── transcript.json # Whisper output keyed by source hash
└── renders/
    └── 2026-…-short.mp4
```

`normalizeProject` remains the seed for versioned migrations. A project
list/index, recent files and autosave-to-disk arrive with the desktop host;
until then the UI communicates “Saved on this device” (localStorage) and never
implies cloud sync.

## 10. Payments and licensing (planned — Dodo Payments)

Boundary types: `src/features/commercial/contracts.ts`; display plans:
`src/features/commercial/plans.ts` (prices are explicitly labelled planned
launch prices; **no checkout exists**).

Planned server-side flow:

1. **Checkout** — server creates a Dodo Payments checkout session for the
   lifetime or monthly product and returns hosted `checkoutUrl`
   (`LicenseService.createCheckout`). Browser never sees a Dodo API key.
2. **Webhook** — Dodo calls the webhook; handler verifies signature with
   `DODO_PAYMENTS_WEBHOOK_SECRET`, is idempotent by event id, records payment
   (`PaymentWebhookEvent`) and issues/extends a licence record
   (`issueLicenseForPaidCheckout`).
3. **Activation** — desktop app calls activation endpoint with licence key +
   device id + app version (`activate`). Server enforces `maxDevices` and stores
   `DeviceActivation` rows, returning a short-lived `sessionToken`.
4. **Verification** — app verifies via server and refreshes the token
   periodically. Expired/refunded/revoked licences are rejected server-side.
   No client-side key check, no embedded secret, no fake unlock screen.
5. **Renewals / cancellations** — subscription webhooks update `expiresAt` and
   `status`; refunds revoke the licence.

Reserved environment variables (server-only; see `.env.example`):
`DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_SECRET`,
`DODO_PAYMENTS_ENVIRONMENT`, `DODO_PAYMENTS_PRODUCT_ID_LIFETIME`,
`DODO_PAYMENTS_PRODUCT_ID_MONTHLY`, `DODO_PAYMENTS_RETURN_URL`,
`LICENSE_SIGNING_SECRET`, `LICENSE_ACTIVATION_LIMIT`.

### App downloads (planned)

No installers exist yet and the site shows no download CTAs. When desktop builds
are ready: signed and notarised macOS/Windows artefacts published from the
release pipeline, linked from a small download manifest (version, platform,
checksum, release notes).

## 11. Decisions and trade-offs

- **Whisper via `whisper.cpp` CPU CLI instead of JS wrappers** — tried
  alternatives failed or were too heavy for the requirement: `nodejs-whisper`
  hit a `GLIBC_2.38` runtime incompatibility on this environment, and
  `transformers.js` pulled roughly 307 MB of ONNX Runtime dependencies. The
  pinned `whisper.cpp` b5907 prebuilt CPU binary (10.4 MB archive) + quantized
  `tiny.en-q5_1` model (32.2 MB) works on ordinary CPU hardware without CUDA, a
  GPU or paid APIs. In local testing the model used ~136 MB peak RSS; 11-second
  speech clips transcribed end-to-end in roughly 5–14 s including FFmpeg
  extraction on a 4-core machine. Trade-off: the managed download currently
  targets Linux x64 glibc and English (`tiny.en`); other platforms/languages use
  env overrides and manual assets.
- **Explicit, verified downloads only** — importing a clip never fetches
  multi-megabyte tools or models. Setup is user-initiated via the UI/API,
  pinned URLs/byte sizes/SHA-256 digests live in `model-catalog.ts`, partial
  downloads are discarded, and failures surface as actionable status instead of
  silently proceeding. Managed files live under gitignored `.zetta/`.
- **Bundled FFmpeg for audio, extensible to rendering** — `ffmpeg-static` 7.0.2
  gives a reproducible local FFmpeg without requiring a system install (override
  with `FFMPEG_PATH`). Audio is normalised to 16 kHz mono PCM WAV before Whisper.
  The FFmpeg resolution/process layer is reusable by the future render engine;
  however no compositing or MP4 export is wired yet.
- **Clean Studio/processing boundary** — client code imports only type-only
  contracts and calls NDJSON routes; filesystem/process/network code stays in
  `src/server/local-processing/`. Child processes are spawned shell-free with
  abort/kill escalation and temp cleanup; Next.js `cacheComponents` compatibility
  is preserved via dynamic route handlers and `turbopackIgnore` on dynamic data
  paths.
- **Generated transcript phrases first, manual sheet retained** — automatic
  transcription populates an editable Billboard edit with real word timing,
  while the manual sheet stays as an explicitly labelled alternative (evenly
  timed preview). Generated and manual phrase sources are displayed separately
  from the original clip, transcript, user overrides and planned output so the
  Studio never blurs generated results with manual input or rendered video.
- **Overrides preserve timing** — `PhraseEdit` changes only caption text and/or
  emphasis; ids and transcript-derived timing stay intact. That keeps phrase
  identity stable for reset, persistence, and eventual render caching.
- **Recipe-owned defaults** — `BILLBOARD_DEFAULTS` and treatment metadata live in
  the versioned recipe rather than scattered in Studio components; typography,
  palette and output controls are optional overrides so future renderers share
  one definition of Billboard.
- **Draft transcript keyed by file identity in localStorage** — saves
  re-transcribing/re-importing the same clip across reloads without storing
  video bytes; normalization prevents malformed storage from breaking planning.
  Trade-off: identity is `name:size:lastModified` (not a content hash), and
  moving to disk project files/project cache is planned.
- **Designed study instead of stock footage** — hero and Studio preview use an
  original SVG speaker silhouette and typographic composition so there are no
  licensing questions, no fake “rendered” demo, and the study reacts to real
  draft settings. Replaceable by real engine output later.
- **Single accent colour + hairline editorial layout** — warm paper, ink, dark
  night stages and signal orange; deliberately avoids generic purple gradients
  and glassmorphism.
- **External store + type-only planned boundaries** — tiny dependency-free
  persistence and committed TypeScript boundaries for engine/MCP/commercial work
  keep the UI and docs aligned without pretending unimplemented runtime code
  works.
- **Truthful commercial/marketing copy** — landing copy distinguishes available
  local transcription (after opt-in setup) from planned rendering; launch prices
  are shown as planned with non-interactive status boxes.
- **Turbopack root pinned** (`process.cwd()` in `next.config.ts`) to keep the
  workspace root unambiguous when parent directories contain lockfiles.

## 12. Recommended next milestones

1. **Local render MVP**: implement source probing and `RenderEngine.render`
   against `TimelineSpec` using the existing FFmpeg/process-runner boundary;
   composite Billboard layers (behind-speaker type first with silhouette/matte
   strategy, lead captions, push), stream `RenderProgress`, verify MP4 outputs in
   9:16, 4:5, 1:1 and 16:9, and only then replace the disabled Export state with
   real `completed` results. Use `planTranscriptPhrases` + `applyPhraseEdits` +
   `compileTimelineSpec` as the planner.
2. **Speaker segmentation and typography layers**: foreground matte/cutout so
   oversized words truly sit behind the speaker; then camera motion, motion
   timing and sound layers from the recipe treatment metadata.
3. **Project files + backend caching**: move drafts/transcripts/media references
   into per-project folders (`.zetta` project files) and cache transcripts by
   source hash; keep localStorage as browser fallback.
4. **Second style + model management**: implement Layercut as a registered recipe
   with its own treatment/layers; add explicit language/model selection and
   manual setup guidance for macOS/Windows.
5. **MCP server**: implement `dispatchCommand` on the shared project core and
   expose the planned tools over stdio/localhost with confirmation gates.
6. **Commercial**: Dodo checkout + webhook + server-side licence activation;
   then desktop download page and signed release pipeline.
