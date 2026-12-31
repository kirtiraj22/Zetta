"use client";

import { Download, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import { cn, formatBytes, formatDuration } from "@/lib/utils";
import { getStyleManifest, isStyleId } from "@/features/styles/catalog";
import type { RenderRecord } from "../types";
import { useCallback, useState } from "react";

interface OutputShelfProps {
  renders: RenderRecord[];
  loading: boolean;
  error: string | null;
  activeId: string | null;
  onOpen: (record: RenderRecord) => void;
  onDelete: (id: string) => void;
  onRefresh: () => void;
}

function dateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function OutputShelf({
  renders,
  loading,
  error,
  activeId,
  onOpen,
  onDelete,
  onRefresh,
}: OutputShelfProps) {
  const [armedId, setArmedId] = useState<string | null>(null);
  const arm = useCallback((id: string) => {
    setArmedId(id);
    window.setTimeout(() => setArmedId((current) => (current === id ? null : current)), 3000);
  }, []);

  return (
    <section
      aria-label="Local output shelf"
      className="rounded-[20px] border border-line bg-paper-soft p-3 sm:p-4"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-medium tracking-[0.14em] text-faint">03</span>
          <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-ink">Finished cuts</h2>
          <span className="rounded-full bg-paper-deep px-2 py-0.5 font-mono text-[9.5px] text-muted">
            {renders.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11.5px] font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3", loading && "animate-spin")} />
          Refresh
        </button>
      </div>

      {error ? (
        <p className="mb-2 rounded-[10px] border border-accent/20 bg-accent-soft/50 px-2.5 py-2 text-[11px] text-accent-deep">
          {error}
        </p>
      ) : null}

      {renders.length === 0 ? (
        <div className="rounded-[13px] border border-dashed border-line-strong bg-white/45 px-3 py-4 text-center">
          <p className="text-[12px] font-medium text-ink-soft">No finished cuts yet</p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Generate a short and its real MP4 lands here, saved on this machine in{" "}
            <code className="font-mono text-[10.5px]">.zetta/renders</code>.
          </p>
        </div>
      ) : (
        <div className="studio-scroll -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
          {renders.map((render) => {
            const manifest = isStyleId(render.styleId)
              ? getStyleManifest(render.styleId)
              : null;
            const colors = manifest?.defaults.palette;
            const active = activeId === render.id;
            const armed = armedId === render.id;
            return (
              <article
                key={render.id}
                className={cn(
                  "group w-[196px] shrink-0 snap-start overflow-hidden rounded-[13px] border bg-white transition-[border-color,box-shadow]",
                  active
                    ? "border-ink shadow-[0_2px_10px_rgba(12,12,13,0.1)]"
                    : "border-line hover:border-line-strong",
                )}
              >
                <button
                  type="button"
                  onClick={() => onOpen(render)}
                  className="block w-full text-left"
                  aria-label={`Open finished ${render.projectName} cut`}
                >
                  <span
                    className="relative flex h-[62px] items-end justify-between px-2.5 pb-2"
                    style={{
                      background: colors
                        ? `linear-gradient(135deg, ${colors.background} 0%, ${colors.background} 45%, ${colors.accent} 165%)`
                        : "linear-gradient(135deg, #141210, #3b3730)",
                      color: colors?.foreground ?? "#f5f2eb",
                    }}
                  >
                    <span className="font-mono text-[8.5px] uppercase tracking-[0.16em] opacity-80">
                      {render.styleName}
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.08em]"
                      style={{
                        backgroundColor: colors?.accent ?? "#e63b14",
                        color: colors?.background ?? "#fff",
                      }}
                    >
                      {render.height >= 720 ? `${render.width}×${render.height}` : "MP4"}
                    </span>
                  </span>
                  <span className="block px-2.5 pt-2">
                    <span className="block truncate text-[11.5px] font-semibold text-ink">
                      {render.projectName}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[9.5px] text-muted">
                      {formatDuration(render.durationMs / 1000)} · {formatBytes(render.sizeBytes)} ·{" "}
                      {dateLabel(render.createdAt)}
                    </span>
                  </span>
                </button>
                <div className="mt-2 flex items-center gap-1 border-t border-line px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => onOpen(render)}
                    className="inline-flex h-6 flex-1 items-center justify-center gap-1 rounded-md text-[10.5px] font-medium text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink"
                  >
                    <ExternalLink className="size-3" />
                    Open
                  </button>
                  <a
                    href={render.url}
                    download={render.fileName}
                    className="inline-flex size-6 items-center justify-center rounded-md text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                    aria-label={`Download ${render.fileName}`}
                    title="Download MP4"
                  >
                    <Download className="size-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      if (armed) {
                        onDelete(render.id);
                        setArmedId(null);
                      } else {
                        arm(render.id);
                      }
                    }}
                    className={cn(
                      "inline-flex h-6 items-center justify-center rounded-md transition-colors",
                      armed
                        ? "bg-accent-soft px-1.5 text-[10px] font-medium text-accent-deep"
                        : "size-6 text-muted hover:bg-accent-soft/60 hover:text-accent-deep",
                    )}
                    aria-label={armed ? "Confirm delete render" : `Delete ${render.fileName}`}
                    title={armed ? "Click again to delete" : "Delete MP4"}
                  >
                    {armed ? "Sure?" : <Trash2 className="size-3" />}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
