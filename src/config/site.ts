export interface NavLink {
  label: string;
  href: string;
}

export const PRIMARY_NAV: readonly NavLink[] = [
  { label: "Styles", href: "/styles" },
  { label: "Workflow", href: "/#workflow" },
  { label: "Local-first", href: "/#local-first" },
  { label: "Pricing", href: "/#pricing" },
  { label: "FAQ", href: "/#faq" },
] as const;

export const FOOTER_LINKS: readonly { title: string; links: readonly NavLink[] }[] = [
  {
    title: "Explore",
    links: [
      { label: "12 styles", href: "/styles" },
      { label: "Workflow", href: "/#workflow" },
      { label: "Local-first", href: "/#local-first" },
      { label: "Pricing", href: "/#pricing" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "Build",
    links: [
      { label: "Build ledger", href: "/#roadmap" },
      { label: "Local pipeline", href: "/#local-first" },
      { label: "Agent control (MCP)", href: "/#roadmap" },
      { label: "Licensing plans", href: "/#pricing" },
    ],
  },
  {
    title: "Studio",
    links: [
      { label: "Open Studio", href: "/studio" },
      { label: "Output library", href: "/renders" },
      { label: "All 12 recipes", href: "/styles" },
      { label: "Cinematic style", href: "/studio?style=cinematic" },
      { label: "Documentary style", href: "/studio?style=documentary" },
      { label: "Explainer style", href: "/studio?style=explainer" },
      { label: "Billboard style", href: "/studio?style=billboard" },
      { label: "Retro style", href: "/studio?style=retro" },
    ],
  },
] as const;

export const SITE = {
  name: "Zetta",
  version: "Studio 0.2",
  tagline:
    "Twelve live editing recipes. Multi-source video, image and audio editing. A finished MP4, rendered on your machine.",
} as const;
