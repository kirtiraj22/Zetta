export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "What is Zetta?",
    answer:
      "Zetta is a local-first video creation and editing platform. Import video, images and audio; pick one of 12 live creative recipes; or shape a multi-source timeline with trims, transitions, captions, titles, graphics and audio layers. Zetta plans the edit, validates it and renders a real MP4 on your machine. The Studio stays approachable with automatic defaults, while an optional local MCP server lets your own AI inspect authorized media, create a structured editing plan and render it through the same engine.",
  },
  {
    question: "What can I do in this build today?",
    answer:
      "The Studio supports multi-source video, image and audio import, an ordered timeline with trims, transitions, fit modes and volume, timeline captions, titles, graphics/callouts, audio layers and a procedural sound bed, 12 live style recipes, local Whisper transcription after an opt-in tool download, local FFmpeg rendering, cancellation, and a saved output shelf with playback and download. A real MCP stdio server exposes workspace media inspection, frames, scene boundaries, projects, editing plans, validation, rendering, progress, cancellation and exports over the same core. Payments and licence activation are not connected yet.",
  },
  {
    question: "Is Zetta available to buy?",
    answer:
      "Not yet. The Studio, multi-source editing, local transcription, local rendering and MCP server are free to use in this build, and no checkout is connected. Prices on the pricing section are planned launch prices for transparency, not offers. When licences open, checkout, subscriptions and device activation will run through Dodo Payments.",
  },
  {
    question: "Does importing a clip upload it?",
    answer:
      "Not to a cloud service. The Studio previews your files through browser-local object URLs and sends them only to Zetta's own local processing routes on this machine; temporary job files are removed when the job ends, and finished MP4s are written to your local .zetta/renders folder. Studio draft settings live in this browser, while imports must be re-attached after a reload. The MCP server can only read media inside explicitly configured workspace directories and stores host projects under .zetta/projects.",
  },
  {
    question: "What are the 12 styles?",
    answer:
      "The original five are Billboard (oversized ember type and lead captions), Eclipse (cobalt type slams, word-pop captions and marquee drift), Layercut (glass cards, checklist rows and an index rail), Afterglow (warm serif pull-quote scenes) and Gridlock (bone-paper brutalist grid with numbered cells). The seven new recipes are Documentary (letterboxed archival framing, serif evidence captions and chapter stamps), Newsprint (masthead, column rules and red-ink ticker captions), Sketchbook (paper grid, tilted note cards and marker callouts), Cinematic (2.39:1 scope bars, teal/amber grade and anamorphic title pushes), Retro (VHS scanlines, chroma-offset type and channel bugs), Explainer (numbered step rail, diagram nodes and checklist callouts) and Minimal (whitespace, hairline rules and one quiet line). Each owns its typography, palette, pacing, composition, motion and procedural sound recipe.",
  },
  {
    question: "How do the website demos work?",
    answer:
      "The five demo MP4s on this site are real 8-second 720p shorts rendered locally by the Zetta FFmpeg engine from silent Pexels stock footage using a scripted manual phrase sheet and procedural sound. All 12 recipes are live in the Studio, but the seven newer recipes do not ship pre-rendered demo videos here yet — open them in Studio to render your own MP4 from real footage.",
  },
  {
    question: "Do I need paid AI APIs?",
    answer:
      "No. Automatic transcription runs on your CPU with whisper.cpp after a one-time, opt-in local tool download. Cutting, compositing, typography, titles, graphics, grading, camera motion, sound mixing and MP4 encoding run through a bundled FFmpeg binary on your machine. No paid AI API is called and no render credits are metered. Bring your own MCP-compatible AI if you want an agent to direct Zetta; the Studio works without one.",
  },
  {
    question: "Which platforms work today?",
    answer:
      "The browser Studio works in current desktop and mobile browsers. Local transcription tool setup currently supports Linux x64 (glibc); other platforms can point Zetta at their own whisper-cli and GGML model. Local rendering uses the bundled ffmpeg-static binary and should run wherever that package runs, though it is CPU-heavy — composition renders with multiple layers and graphics take longer than a single-clip cut. Tested locally on Linux x64.",
  },
  {
    question: "How do AI agents control Zetta?",
    answer:
      "Zetta ships a real MCP server built with the official TypeScript MCP SDK over stdio. Start it with npm run --silent mcp -- --workspace /path/to/media (use --silent because npm's script banner otherwise writes to stdout; or launch tsx src/mcp/stdio.ts directly for MCP client configs; repeat --workspace or set ZETTA_WORKSPACE_DIRS for more roots). It exposes tools for media discovery, metadata, frames, scene boundaries, transcription, project management, editing plans, validation, rendering, job progress, cancellation, export metadata and output retrieval, plus resources and prompts that describe the catalog and workflow. The server uses the same validation, recipes, composition planner and local renderer as Studio. Any stdio MCP client can launch it; our smoke tests use the official SDK client. See docs/MCP.md for configuration.",
  },
  {
    question: "How will payment and licensing work?",
    answer:
      "When licences open, checkout, subscriptions and purchase verification will run through Dodo Payments. Licence validation and device-activation limits will be enforced server-side; no client-side unlock checks. No payment or licence code exists in this build.",
  },
] as const;

export interface WorkflowStep {
  index: string;
  title: string;
  description: string;
  status: "Live in Studio" | "In development";
}

export const WORKFLOW_STEPS: readonly WorkflowStep[] = [
  {
    index: "01",
    title: "Drop in your media",
    description:
      "Choose video clips, still images and audio tracks from your phone, camera or disk. They load straight from local files — no account, no cloud upload, no queue.",
    status: "Live in Studio",
  },
  {
    index: "02",
    title: "Pick a recipe",
    description:
      "Choose one of 12 live recipes — from Billboard and Eclipse to Documentary, Newsprint, Sketchbook, Cinematic, Retro, Explainer and Minimal — or let the automatic edit run.",
    status: "Live in Studio",
  },
  {
    index: "03",
    title: "Shape the timeline",
    description:
      "Optionally trim segments, add stills, transitions, captions, titles, graphics/callouts and music layers in the Edit tab, with recipes still supplying the creative defaults.",
    status: "Live in Studio",
  },
  {
    index: "04",
    title: "Generate & download",
    description:
      "Render a real local MP4, review progress, cancel if needed, then play or download from your output shelf. Your AI can drive the same projects and renders through MCP.",
    status: "Live in Studio",
  },
] as const;

export interface LedgerItem {
  name: string;
  status: "Available" | "In development" | "Planned";
}

export const BUILD_LEDGER: readonly LedgerItem[] = [
  { name: "Studio shell & local import", status: "Available" },
  { name: "12 live style recipes", status: "Available" },
  { name: "Multi-source timeline, captions & audio", status: "Available" },
  { name: "Draft persistence & phrase editing", status: "Available" },
  { name: "Local Whisper transcription", status: "Available" },
  { name: "Local FFmpeg MP4 render engine", status: "Available" },
  { name: "Output library, playback & download", status: "Available" },
  { name: "MCP stdio server for agents", status: "Available" },
  { name: "Dodo checkout & activation", status: "Planned" },
] as const;
