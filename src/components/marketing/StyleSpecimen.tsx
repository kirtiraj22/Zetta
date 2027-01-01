import { getStyleDefaults, getStyleManifest } from "@/features/styles/catalog";
import type { StyleId, TypographySettings } from "@/features/studio/types";

const FONT_FAMILY: Record<TypographySettings["fontId"], string> = {
  anton: "var(--font-billboard)",
  archivo: "var(--font-black)",
  serif: "var(--font-serif)",
};

/**
 * An honest, non-video recipe study rendered from the live style defaults.
 * Used only where a pre-rendered demo MP4 does not exist yet.
 */
export function StyleSpecimen({ styleId }: { styleId: StyleId }) {
  const manifest = getStyleManifest(styleId);
  const defaults = getStyleDefaults(styleId);
  const { palette, typography } = defaults;
  const fontFamily = FONT_FAMILY[typography.fontId];

  return (
    <div
      className="relative flex h-full w-full flex-col justify-between overflow-hidden p-4 text-left"
      style={{
        background: `linear-gradient(165deg, ${palette.background} 0%, ${palette.background} 62%, ${palette.accent} 185%)`,
        color: palette.foreground,
      }}
    >
      <div
        className="pointer-events-none absolute -right-8 top-10 size-28 rounded-full border"
        style={{ borderColor: palette.accent, opacity: 0.45 }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -left-10 bottom-14 size-24 rounded-[18px] border"
        style={{ borderColor: palette.foreground, opacity: 0.18 }}
        aria-hidden="true"
      />
      <div className="relative flex items-center justify-between gap-2 font-mono text-[8px] uppercase tracking-[0.14em] opacity-70">
        <span>Recipe study</span>
        <span>{manifest.name}</span>
      </div>

      <div className="relative">
        <span
          className="inline-block h-1 w-8 rounded-full"
          style={{ backgroundColor: palette.accent }}
          aria-hidden="true"
        />
        <p
          className={`mt-3 text-[30px] leading-[0.92] tracking-[-0.03em] ${
            typography.uppercase ? "uppercase" : ""
          }`}
          style={{ fontFamily }}
        >
          {manifest.name}
        </p>
        <p className="mt-2.5 text-[10.5px] leading-snug opacity-75">{manifest.tagline}</p>
      </div>

      <div
        className="relative rounded-full border px-2.5 py-1.5 text-center font-mono text-[8px] uppercase tracking-[0.12em] opacity-85"
        style={{ borderColor: `${palette.foreground}33` }}
      >
        Live recipe · render your own
      </div>
    </div>
  );
}
