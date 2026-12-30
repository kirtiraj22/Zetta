export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: "What is Zetta?",
    answer:
      "Zetta is a local-first, AI-assisted editing tool for short-form video. Its first signature style, Billboard, turns plain talking-head clips into cinematic shorts with oversized type behind the speaker, kinetic captions and camera moves. The long-term product pairs a Studio interface with a local render engine and an MCP server for agents.",
  },
  {
    question: "Is Zetta available to buy today?",
    answer:
      "Not yet. The Studio foundation on this site is free to use and no checkout is connected. Paid licences will open when the local render engine is ready. Prices on this page are planned launch prices, not offers.",
  },
  {
    question: "Does importing a clip upload it?",
    answer:
      "Not to a cloud service. The Studio previews the file straight from a browser-local object URL. For automatic transcription it streams the clip to Zetta's local processing route on this same machine, deletes the temporary files when the job ends, and keeps the video out of storage. Only the generated transcript and draft settings are saved in this browser; closing or refreshing the tab releases the clip.",
  },
  {
    question: "What is the Billboard style?",
    answer:
      "Billboard sets one oversized word per phrase behind the speaker, with a thin lead caption and a slow camera push. The Studio ships a live, editable style study so you can tune typeface, scale, palette and format now. Real rendered output arrives with the engine — the current preview is clearly labelled as a study, not a render.",
  },
  {
    question: "Do I need paid AI APIs?",
    answer:
      "No. Automatic transcription runs on your CPU with whisper.cpp after a one-time, opt-in tool download, and audio extraction uses a bundled FFmpeg binary. Planned rendering is local FFmpeg compositing too. The core edit does not call a paid AI API or sell render credits; AI agents are optional directors, not a dependency.",
  },
  {
    question: "Which platforms will the local engine support?",
    answer:
      "The planned render engine targets macOS and Windows, while automatic local transcription setup currently supports Linux x64 (glibc); other platforms can point Zetta at their own whisper-cli and GGML model. The browser Studio works today in current desktop and mobile browsers, while serious editing and rendering are designed around a desktop-class machine.",
  },
  {
    question: "How will AI agents control Zetta?",
    answer:
      "A future MCP server will expose project operations — import, trim, style, caption and render — over the same project core the Studio uses. It is not shipped in this build, and no MCP endpoint is live yet.",
  },
  {
    question: "How will payment and licensing work?",
    answer:
      "When licences open, checkout, subscriptions and purchase verification will run through Dodo Payments. Licence validation and device-activation limits will be enforced server-side; the desktop app will never validate a key on its own. No payment or licence code exists in this build.",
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
      "Choose a clip from your phone or camera. It loads straight into the browser — no account, no upload, no queue.",
    status: "Live in Studio",
  },
  {
    index: "02",
    title: "Choose the look",
    description:
      "Start with Billboard, then tune typeface, word scale, palette and aspect ratio while the study updates in front of you.",
    status: "Live in Studio",
  },
  {
    index: "03",
    title: "Direct the cut",
    description:
      "Trim dead air, place words on the beat and stack graphics and sound. In time, ask an agent through MCP to do the same.",
    status: "In development",
  },
  {
    index: "04",
    title: "Render on your machine",
    description:
      "The local engine turns the draft into a finished MP4 — frames, type, sound and all — with no render credits.",
    status: "In development",
  },
] as const;

export interface LedgerItem {
  name: string;
  status: "Available" | "In development" | "Planned";
}

export const BUILD_LEDGER: readonly LedgerItem[] = [
  { name: "Studio shell & local import", status: "Available" },
  { name: "Billboard style study", status: "Available" },
  { name: "Draft persistence", status: "Available" },
  { name: "Local Whisper transcription", status: "Available" },
  { name: "Local FFmpeg render engine", status: "In development" },
  { name: "MCP server for agents", status: "Planned" },
  { name: "Dodo checkout & activation", status: "Planned" },
] as const;
