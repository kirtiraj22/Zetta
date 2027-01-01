/**
 * Commercial plan definitions.
 *
 * These are display + architecture descriptors only. No checkout, licence
 * issuance or activation code exists in this build. See docs/ARCHITECTURE.md
 * ("Payments & licensing") for the future Dodo Payments integration boundary.
 */

export type PlanAvailability = "available" | "planned";

export interface PlanFeature {
  label: string;
  included: boolean;
}

export interface PlanCta {
  /** `studio` opens the free Studio; `status` is a non-interactive launch note. */
  kind: "studio" | "status";
  label: string;
  note?: string;
}

export interface Plan {
  id: "foundation" | "lifetime" | "monthly";
  name: string;
  price: string;
  priceSuffix: string;
  priceNote: string;
  tagline: string;
  availability: PlanAvailability;
  badge: string;
  featured?: boolean;
  features: readonly PlanFeature[];
  cta: PlanCta;
}

export type PlanId = Plan["id"];

export const PLANS: readonly Plan[] = [
  {
    id: "foundation",
    name: "Foundation",
    price: "$0",
    priceSuffix: "free in this build",
    priceNote: "Available now · no account",
    tagline: "Everything live today, open in your browser.",
    availability: "available",
    badge: "Available now",
    features: [
      { label: "Studio in your browser", included: true },
      { label: "All 12 live style recipes", included: true },
      { label: "Multi-source timeline, captions, titles & audio layers", included: true },
      { label: "Local transcription & automatic whisper.cpp setup", included: true },
      { label: "Real local FFmpeg MP4 renders (720p / 1080p)", included: true },
      { label: "Output shelf, playback & downloads", included: true },
      { label: "Local MCP stdio server for your own AI", included: true },
      { label: "Drafts saved on this device", included: true },
    ],
    cta: { kind: "studio", label: "Open Studio" },
  },
  {
    id: "lifetime",
    name: "Lifetime",
    price: "$99",
    priceSuffix: "once",
    priceNote: "Planned launch price",
    tagline: "Pay once. Keep the engine and every style pack.",
    availability: "planned",
    badge: "Planned · best value",
    featured: true,
    features: [
      { label: "Everything in Foundation", included: true },
      { label: "Commercial licence for rendered output", included: true },
      { label: "Every current and future style pack", included: true },
      { label: "All updates, for good", included: true },
      { label: "Server-verified licence activation", included: true },
    ],
    cta: {
      kind: "status",
      label: "Checkout not connected yet",
      note: "Rendering is unlocked and free in this build. No payment is collected today.",
    },
  },
  {
    id: "monthly",
    name: "Monthly",
    price: "$19",
    priceSuffix: "per month",
    priceNote: "Planned launch price",
    tagline: "For busy release weeks and seasonal projects.",
    availability: "planned",
    badge: "Planned",
    features: [
      { label: "Everything in Foundation", included: true },
      { label: "Commercial licence while active", included: true },
      { label: "Every style pack", included: true },
      { label: "Cancel when the sprint ends", included: true },
      { label: "Permanent licence", included: false },
    ],
    cta: {
      kind: "status",
      label: "Subscriptions are not open yet",
      note: "Monthly billing will be handled by Dodo Payments when licensing ships.",
    },
  },
] as const;
