export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "What is Zetta?",
    answer:
      "Zetta is a local-first short-form video studio. Import a talking-head clip, pick one of five editing recipes — Billboard, Eclipse, Layercut, Afterglow or Gridlock — and Zetta plans cuts, typography, grade, camera motion and sound, then renders a finished MP4 on your machine. The Studio stays fast and mostly automatic; manual type, colour, phrase and output controls are optional fine-tunes.",
  },
  {
    question: "What can I do in this build today?",
    answer:
      "Everything in the five-style Studio is live: local clip import and preview, automatic local Whisper transcription after an opt-in tool download, scripted manual phrases, five real style recipes, local FFmpeg rendering, a saved output shelf, playback and download. Payments, licence activation and the MCP server are not connected yet.",
  },
  {
    question: "Is Zetta available to buy?",
    answer:
      "Not yet. Studio, local transcription and local rendering are free to use in this build, and no checkout is connected. Prices on the pricing section are planned launch prices for transparency, not offers. When licences open, checkout, subscriptions and device activation will run through Dodo Payments.",
  },
  {
    question: "Does importing a clip upload it?",
    answer:
      "Not to a cloud service. The Studio previews your file through a browser-local object URL. Local transcription and rendering send the clip only to Zetta's own local processing routes on this same machine; temporary job files are removed when the job ends, and finished MP4s are written to your local .zetta/renders folder. The clip is released when you close or refresh the tab unless you rendered it. Only your draft settings are saved in this browser.",
  },
  {
    question: "What are the five styles?",
    answer:
      "Billboard is oversized ember type behind the speaker with a lead caption; Eclipse is a fast cobalt type slam with word-pop captions and a drifting marquee; Layercut builds editorial cards, a checklist and an index rail; Afterglow is a warm serif style with full-frame pull quotes; Gridlock is a bone-paper brutalist grid with numbered cells. Each style owns its own typography, palette, pacing, grade, motion and procedural sound recipe — and you can override type, colour and phrases in the inspector.",
  },
  {
    question: "How do the website demos work?",
    answer:
      "Every demo MP4 on this site is a real 8-second 720p short rendered locally by the Zetta FFmpeg engine from silent Pexels stock footage using a scripted manual phrase sheet and procedural sound. Automatic speech transcription is validated separately with local Whisper. The demos are not simulations or browser mockups.",
  },
  {
    question: "Do I need paid AI APIs?",
    answer:
      "No. Automatic transcription runs on your CPU with whisper.cpp after a one-time, opt-in local tool download. Cutting, typography, grading, camera motion, sound synthesis and MP4 encoding all run through a bundled FFmpeg binary on your machine. No paid AI API is called and no render credits are metered. AI agents are planned as optional directors, not a dependency.",
  },
  {
    question: "Which platforms work today?",
    answer:
      "The browser Studio works in current desktop and mobile browsers. Local transcription tool setup currently supports Linux x64 (glibc); other platforms can point Zetta at their own whisper-cli and GGML model. Local rendering uses the bundled ffmpeg-static binary and should run wherever that package runs, though it is CPU-heavy — 720p is the default and 1080p is available for faster machines. Tested locally on Linux x64.",
  },
  {
    question: "How will AI agents control Zetta?",
    answer:
      "A future MCP server will expose project operations — import, plan, style, caption and render — over the same deterministic project core the Studio uses. It is not shipped in this build, and no MCP endpoint is live yet.",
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
    title: "Drop in your take",
    description:
      "Choose a clip from your phone or camera. It loads straight from disk — no account, no upload to a cloud, no queue.",
    status: "Live in Studio",
  },
  {
    index: "02",
    title: "Pick a style",
    description:
      "Choose Billboard, Eclipse, Layercut, Afterglow or Gridlock. Each recipe sets its own typography, palette, pacing and sound.",
    status: "Live in Studio",
  },
  {
    index: "03",
    title: "Generate a real MP4",
    description:
      "One local FFmpeg pass applies dead-air cuts, framing, grade, camera motion, burned typography, speech loudness and procedural sound.",
    status: "Live in Studio",
  },
  {
    index: "04",
    title: "Fine-tune & download",
    description:
      "Watch the finished cut, open it from your local shelf, download it, or adjust type, colour and phrases and render again. MCP agent control is planned next.",
    status: "Live in Studio",
  },
] as const;

export interface LedgerItem {
  name: string;
  status: "Available" | "In development" | "Planned";
}

export const BUILD_LEDGER: readonly LedgerItem[] = [
  { name: "Studio shell & local import", status: "Available" },
  { name: "Five live style recipes", status: "Available" },
  { name: "Draft persistence & phrase editing", status: "Available" },
  { name: "Local Whisper transcription", status: "Available" },
  { name: "Local FFmpeg MP4 render engine", status: "Available" },
  { name: "Output library, playback & download", status: "Available" },
  { name: "MCP server for agents", status: "Planned" },
  { name: "Dodo checkout & activation", status: "Planned" },
] as const;
