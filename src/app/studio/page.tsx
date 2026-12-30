import type { Metadata } from "next";
import { StudioShell } from "@/features/studio/components/StudioShell";

export const metadata: Metadata = {
  title: "Studio",
  description:
    "Import a clip, preview it locally and shape the Billboard look with live typography, colour and output controls. No account, no upload.",
};

export default function StudioPage() {
  return <StudioShell />;
}
