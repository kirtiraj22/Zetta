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
    priceNote: "Available now",
    tagline: "Open the Studio and shape the look today.",
    availability: "available",
    badge: "Available now",
    features: [
      { label: "Studio in your browser", included: true },
      { label: "Local clip import and source preview", included: true },
      { label: "Billboard type, colour and format controls", included: true },
      { label: "Drafts saved on this device", included: true },
      { label: "Local render engine", included: false },
      { label: "Licence activation", included: false },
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
      { label: "Local FFmpeg render engine at launch", included: true },
      { label: "Every style pack, including Billboard and Layercut", included: true },
      { label: "All updates, for good", included: true },
      { label: "Server-verified licence activation", included: true },
    ],
    cta: {
      kind: "status",
      label: "Checkout opens with the render engine",
      note: "No payment is collected today.",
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
      { label: "Local render engine while the plan is active", included: true },
      { label: "Every style pack", included: true },
      { label: "Cancel when the sprint ends", included: true },
      { label: "Permanent licence", included: false },
    ],
    cta: {
      kind: "status",
      label: "Subscriptions are not open yet",
      note: "Monthly billing will be handled by Dodo Payments.",
    },
  },
] as const;
