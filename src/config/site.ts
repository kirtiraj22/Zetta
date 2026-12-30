export interface NavLink {
  label: string;
  href: string;
}

export const PRIMARY_NAV: readonly NavLink[] = [
  { label: "Billboard", href: "#billboard" },
  { label: "Workflow", href: "#workflow" },
  { label: "Local-first", href: "#local-first" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
] as const;

export const FOOTER_LINKS: readonly { title: string; links: readonly NavLink[] }[] = [
  {
    title: "Explore",
    links: [
      { label: "Billboard style", href: "#billboard" },
      { label: "Workflow", href: "#workflow" },
      { label: "Local-first", href: "#local-first" },
      { label: "Pricing", href: "#pricing" },
      { label: "FAQ", href: "#faq" },
    ],
  },
  {
    title: "Build",
    links: [
      { label: "Build ledger", href: "#roadmap" },
      { label: "Local pipeline", href: "#local-first" },
      { label: "Agent control (MCP)", href: "#roadmap" },
      { label: "Licensing plans", href: "#pricing" },
    ],
  },
  {
    title: "Studio",
    links: [
      { label: "Open Studio", href: "/studio" },
      { label: "Style study", href: "#billboard" },
      { label: "Before & after", href: "#billboard" },
    ],
  },
] as const;

export const SITE = {
  name: "Zetta",
  version: "Foundation 0.1",
  tagline: "Cinematic short-form, composed and rendered on your machine.",
} as const;
