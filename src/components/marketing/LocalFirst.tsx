import {
  AudioLines,
  CheckCircle2,
  CircleSlash,
  Clapperboard,
  FileVideo,
  HardDrive,
  ListTree,
  WifiOff,
} from "lucide-react";
import { Badge, Container, SectionLabel } from "@/components/ui/primitives";

const PROMISES = [
  {
    icon: HardDrive,
    title: "No upload step",
    description:
      "Your video, images and audio open through local object URLs. Transcription and rendering talk only to local routes on this machine.",
  },
  {
    icon: CircleSlash,
    title: "No render credits",
    description: "Rendering is deterministic local compute. Nothing meters frames or sells top-ups.",
  },
  {
    icon: WifiOff,
    title: "No connection required",
    description:
      "After the one-time speech-tool download, transcription, previews and local MP4 renders work with Wi-Fi off.",
  },
] as const;

const PIPELINE = [
  {
    icon: FileVideo,
    title: "Your media",
    note: "Video, images and audio read straight from disk — phone, camera, screen recording or music.",
    tag: "Local file",
  },
  {
    icon: AudioLines,
    title: "Transcript & timing",
    note: "After an explicit one-time download, whisper.cpp transcribes on your CPU and finds every word and pause.",
    tag: "Whisper · CPU",
  },
  {
    icon: ListTree,
    title: "Composition plan",
    note: "Your draft and multi-source timeline compile into a deterministic edit description.",
    tag: "JSON",
  },
  {
    icon: Clapperboard,
    title: "FFmpeg render",
    note: "Local FFmpeg encoding for cuts, transitions, compositing, typography, titles, graphics, camera motion and the audio mix.",
    tag: "FFmpeg",
  },
  {
    icon: CheckCircle2,
    title: "Finished MP4",
    note: "Saved to your local output shelf for playback and download — 9:16, 4:5, 1:1 or 16:9.",
    tag: "H.264 · AAC",
  },
] as const;

export function LocalFirst() {
  return (
    <section id="local-first" className="py-16 sm:py-24">
      <Container>
        <div className="grain relative overflow-hidden rounded-[28px] bg-night p-6 text-paper sm:rounded-[36px] sm:p-10 lg:p-14">
          <div
            className="pointer-events-none absolute left-[-10%] top-[-25%] h-[70%] w-[55%] rounded-full opacity-70 blur-3xl"
            style={{
              background: "radial-gradient(closest-side, rgba(255,74,31,0.18), transparent 72%)",
            }}
            aria-hidden="true"
          />
          <div
            className="bg-blueprint-dark pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]"
            aria-hidden="true"
          />

          <div className="relative grid gap-12 lg:grid-cols-[0.98fr_1.02fr] lg:items-center lg:gap-16">
            {/* Copy */}
            <div>
              <SectionLabel tone="light">Local-first by design</SectionLabel>
              <h2 className="mt-5 text-balance text-[clamp(2.4rem,4.9vw,4.2rem)] font-medium leading-[0.98] tracking-[-0.045em] text-paper">
                Your footage stays on your machine.{" "}
                <span className="font-serif font-normal italic tracking-[-0.025em] text-paper/50">
                  Full stop.
                </span>
              </h2>
              <p className="mt-6 max-w-[480px] text-[16px] leading-relaxed text-paper/65">
                The Studio previews local files in your browser, on-device transcription runs on
                your own CPU once you opt in, and the bundled FFmpeg engine renders the finished
                MP4 on your own hardware — no queue, no credit meter, no copy in someone
                else&apos;s bucket.
              </p>

              <ul className="mt-9">
                {PROMISES.map((promise) => (
                  <li
                    key={promise.title}
                    className="flex gap-4 border-t border-white/10 py-5 first:border-t-0 first:pt-0"
                  >
                    <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-[12px] border border-white/10 bg-white/[0.04] text-accent">
                      <promise.icon className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-[15px] font-medium tracking-[-0.01em] text-paper">
                        {promise.title}
                      </h3>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-paper/55">
                        {promise.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Pipeline */}
            <div className="relative rounded-[24px] border border-night-line bg-night-2/90 p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-paper/50">
                  Local pipeline
                </p>
                <Badge tone="dark">Multi-source + local render live</Badge>
              </div>

              <ol className="relative mt-6">
                <span
                  className="absolute bottom-8 left-[19px] top-5 w-px bg-night-line"
                  aria-hidden="true"
                />
                <span className="pipeline-pulse" aria-hidden="true" />
                {PIPELINE.map((node, index) => (
                  <li
                    key={node.title}
                    className={`relative flex gap-4 ${index === PIPELINE.length - 1 ? "" : "pb-6"}`}
                  >
                    <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full border border-night-line bg-night-2 text-paper/85">
                      <node.icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <p className="text-[14px] font-medium tracking-[-0.01em] text-paper">
                          {node.title}
                        </p>
                        <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-paper/35">
                          {node.tag}
                        </span>
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-paper/55">{node.note}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <p className="mt-6 rounded-[14px] border border-white/10 bg-white/[0.03] px-4 py-3 text-[12px] leading-relaxed text-paper/55">
                Automatic transcription runs locally with whisper.cpp after an explicit tool
                download. Rendering runs locally with the bundled ffmpeg-static binary. Temporary
                files are cleaned up after each job; finished MP4s stay in{" "}
                <code className="font-mono text-[10.5px] text-paper/70">.zetta/renders</code> until
                you delete them. No cloud bucket, no render credits.
              </p>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
