"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Clapperboard,
  Download,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import { getStyleManifest, isStyleId } from "@/features/styles/catalog";
import { normalizeRenderRecord } from "@/features/studio/store";
import type { RenderRecord } from "@/features/studio/types";
import { cn, formatBytes, formatDuration } from "@/lib/utils";

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RenderLibrary() {
  const [renders, setRenders] = useState<RenderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    setRefreshKey((key) => key + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/renders", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Could not load the local render library (${response.status}).`);
        }
        const body = (await response.json()) as { renders?: unknown[] };
        const normalized = (Array.isArray(body.renders) ? body.renders : [])
          .map(normalizeRenderRecord)
          .filter((item): item is RenderRecord => Boolean(item));
        if (cancelled) return;
        setRenders(normalized);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(
          cause instanceof Error ? cause.message : "Could not load the local render library.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const remove = useCallback(async (id: string) => {
    setDeletingId(id);
    try {
      const response = await fetch(`/api/renders/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        throw new Error(`Could not delete the render (${response.status}).`);
      }
      setRenders((current) => current.filter((item) => item.id !== id));
      setArmedId(null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the render.");
    } finally {
      setDeletingId(null);
    }
  }, []);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge tone="live" dot>
            Local library
          </Badge>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-faint">
            {loading ? "Reading…" : `${renders.length} finished cut${renders.length === 1 ? "" : "s"}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white/70 px-3.5 text-[12.5px] font-medium text-ink-soft transition-colors hover:border-line-strong hover:text-ink disabled:opacity-50"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            Refresh
          </button>
          <Link
            href="/studio"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-paper transition-colors hover:bg-ink-soft"
          >
            <Clapperboard className="size-3.5" />
            New render
          </Link>
        </div>
      </div>

      {error ? (
        <p className="mt-5 rounded-[14px] border border-accent/25 bg-accent-soft/55 px-4 py-3 text-[12.5px] leading-relaxed text-accent-deep">
          {error}
        </p>
      ) : null}

      {!loading && renders.length === 0 ? (
        <div className="mt-8 rounded-[26px] border border-dashed border-line-strong bg-white/45 px-6 py-14 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full border border-line bg-paper text-ink-soft">
            <Clapperboard className="size-5" />
          </span>
          <h2 className="mt-4 text-[22px] font-medium tracking-[-0.03em] text-ink">
            No finished cuts on this machine yet
          </h2>
          <p className="mx-auto mt-2 max-w-[470px] text-[14px] leading-relaxed text-muted">
            Open the Studio, import a clip, choose one of the five styles and press Generate. The
            rendered MP4 is saved locally under{" "}
            <code className="font-mono text-[12px] text-ink-soft">.zetta/renders</code> and appears
            here automatically.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
            <Link
              href="/studio"
              className="inline-flex h-10 items-center gap-1.5 rounded-[11px] bg-ink px-4 text-[13px] font-semibold text-paper transition-colors hover:bg-ink-soft"
            >
              Open Studio
              <ArrowUpRight className="size-4" />
            </Link>
            <Link
              href="/styles"
              className="inline-flex h-10 items-center gap-1.5 rounded-[11px] border border-line-strong bg-white/70 px-4 text-[13px] font-medium text-ink-soft transition-colors hover:border-ink hover:text-ink"
            >
              Browse the five styles
            </Link>
          </div>
        </div>
      ) : null}

      {renders.length > 0 ? (
        <div className="mt-7 grid gap-4 lg:grid-cols-2">
          {renders.map((render) => {
            const manifest = isStyleId(render.styleId)
              ? getStyleManifest(render.styleId)
              : null;
            const palette = manifest?.defaults.palette;
            const armed = armedId === render.id;
            const deleting = deletingId === render.id;
            return (
              <article
                key={render.id}
                className="flex flex-col gap-4 rounded-[22px] border border-line bg-white/65 p-3.5 sm:flex-row sm:p-4"
              >
                <div
                  className="relative mx-auto w-full max-w-[180px] shrink-0 overflow-hidden rounded-[16px] bg-black sm:mx-0 sm:w-[144px]"
                  style={{ aspectRatio: "9 / 16" }}
                >
                  <video
                    key={render.id}
                    src={render.url}
                    controls
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-cover"
                    aria-label={`Finished ${render.projectName} MP4`}
                  />
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.14em]"
                      style={{
                        backgroundColor: palette?.background ?? "#141210",
                        color: palette?.foreground ?? "#f5f2eb",
                      }}
                    >
                      <span
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: palette?.accent ?? "#ff4a1f" }}
                        aria-hidden="true"
                      />
                      {render.styleName}
                    </span>
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.13em] text-faint">
                      {render.width}×{render.height} · {render.fps} fps
                    </span>
                  </div>
                  <h2 className="mt-2.5 truncate text-[18px] font-medium tracking-[-0.025em] text-ink">
                    {render.projectName}
                  </h2>
                  <p className="mt-1 truncate font-mono text-[10.5px] text-muted">
                    {render.fileName}
                  </p>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-3.5 text-[12px]">
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                        Length
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink">
                        {formatDuration(render.durationMs / 1000)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                        Size
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink">{formatBytes(render.sizeBytes)}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                        Rendered locally
                      </dt>
                      <dd className="mt-0.5 font-medium text-ink">{formatDate(render.createdAt)}</dd>
                    </div>
                  </dl>
                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                    <a
                      href={render.url}
                      download={render.fileName}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-ink px-3 text-[12px] font-semibold text-paper transition-colors hover:bg-ink-soft"
                    >
                      <Download className="size-3.5" />
                      Download MP4
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        if (armed) {
                          void remove(render.id);
                        } else {
                          setArmedId(render.id);
                          window.setTimeout(
                            () => setArmedId((current) => (current === render.id ? null : current)),
                            3000,
                          );
                        }
                      }}
                      disabled={deleting}
                      className={cn(
                        "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-medium transition-colors disabled:opacity-50",
                        armed
                          ? "border-accent/30 bg-accent-soft text-accent-deep"
                          : "border-line-strong bg-white text-ink-soft hover:border-ink/30 hover:text-ink",
                      )}
                    >
                      <Trash2 className="size-3.5" />
                      {deleting ? "Deleting…" : armed ? "Click again to delete" : "Delete"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
