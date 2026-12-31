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
      { label: "Five styles", href: "/styles" },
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
      { label: "Billboard style", href: "/studio?style=billboard" },
      { label: "Eclipse style", href: "/studio?style=eclipse" },
      { label: "Layercut style", href: "/studio?style=layercut" },
      { label: "Afterglow style", href: "/studio?style=afterglow" },
      { label: "Gridlock style", href: "/studio?style=gridlock" },
    ],
  },
] as const;

export const SITE = {
  name: "Zetta",
  version: "Studio 0.2",
  tagline: "Five designed editing recipes. One raw clip. A finished MP4, rendered on your machine.",
} as const;
