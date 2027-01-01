import type { Metadata, Viewport } from "next";
import {
  Anton,
  Archivo_Black,
  Instrument_Sans,
  Instrument_Serif,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

// Loaded for the Billboard style study and the Studio type controls.
const anton = Anton({
  variable: "--font-anton",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const archivoBlack = Archivo_Black({
  variable: "--font-archivo-black",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Zetta — Set your words in lights",
    template: "%s · Zetta",
  },
  description:
    "Zetta turns raw footage into finished styled shorts. Twelve live editing recipes — from Billboard and Eclipse to Documentary, Cinematic, Explainer and Minimal — combine with a multi-source timeline of video, images, captions, titles, graphics and audio, then render a real MP4 on your own machine. A local MCP server lets your own AI drive the same core.",
  applicationName: "Zetta",
  keywords: [
    "video editor",
    "short-form video",
    "Reels",
    "YouTube Shorts",
    "talking head",
    "kinetic typography",
    "local-first",
    "local video renderer",
    "FFmpeg",
    "Billboard",
    "Eclipse",
    "Layercut",
    "Afterglow",
    "Gridlock",
    "Documentary",
    "Newsprint",
    "Sketchbook",
    "Cinematic",
    "Retro",
    "Explainer",
    "Minimal",
    "MCP server",
    "multi-source video editor",
  ],
  openGraph: {
    type: "website",
    siteName: "Zetta",
    title: "Zetta — Set your words in lights",
    description:
      "Twelve designed editing recipes and a multi-source timeline that turn raw footage into finished MP4 shorts, rendered locally on your own machine.",
    url: "/",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Zetta — Set your words in lights." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Zetta — Set your words in lights",
    description:
      "Raw media in, finished styled MP4 out — 12 editing recipes, multi-source editing and local MCP control rendered on your machine.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#f5f2ec",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${instrumentSans.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable} ${anton.variable} ${archivoBlack.variable} antialiased`}
    >
      <body className="min-h-dvh bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
