"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { cn, formatTimecode } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import {
  BILLBOARD_SCRIPT_EXAMPLE,
  MAX_CAPTION_CHARS,
  MAX_EMPHASIS_WORDS,
  extractCaptionTokens,
  planScriptPhrases,
} from "@/features/styles/billboard";
import type { TimelinePhrase } from "@/features/rendering/contracts";
import { MAX_SCRIPT_CHARS } from "../../constants";
import { countTranscriptWords, transcriptPlainText } from "../../phrases";
import type { ResolvedPhrases } from "../../phrases";
import type { TranscriptionUiModel } from "../../transcription-model";
import type {
  PhraseEdit,
  PhraseMode,
  TranscriptSource,
} from "../../types";
import { TranscriptionStatus } from "../TranscriptionStatus";
import type { Transcript } from "@/features/rendering/contracts";

interface PhrasesControlsProps {
  script: string;
  transcript: Transcript | null;
  transcriptSource: TranscriptSource | null;
  phraseMode: PhraseMode;
  phraseEdits: Record<string, PhraseEdit>;
  resolvedPhrases: ResolvedPhrases;
  /** True when a decodable clip is loaded. */
  hasClip: boolean;
  /** Clip duration in milliseconds, or 0 while metadata is still loading. */
  clipDurationMs: number;
  transcription: TranscriptionUiModel;
  onUpdateScript: (script: string) => void;
  onSetPhraseMode: (mode: PhraseMode) => void;
  onSetPhraseEdit: (phraseId: string, edit: PhraseEdit | null) => void;
  onClearPhraseEdits: () => void;
  onSetupTranscription: () => void;
  onRetryTranscription: () => void;
  onCancelTranscription: () => void;
  onRefreshTranscription: () => void;
  onSeek?: (timeMs: number) => void;
}

const MINI_BUTTON_CLASSES =
  "rounded-md px-2 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink";

function GeneratedPhraseRow({
  phrase,
  index,
  edit,
  showTiming,
  canSeek,
  onSetEdit,
  onSeek,
}: {
  phrase: TimelinePhrase;
  index: number;
  edit: PhraseEdit | undefined;
  showTiming: boolean;
  canSeek: boolean;
  onSetEdit: (phraseId: string, edit: PhraseEdit | null) => void;
  onSeek?: (timeMs: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const activeCaption = draft ?? phrase.caption;
  const tokens = extractCaptionTokens(activeCaption);
  const selectedEmphasis = new Set(
    (edit?.emphasis ?? []).map((token) => token.toLowerCase()),
  );
  const edited = Boolean(edit);

  function updateText(value: string) {
    setDraft(value);
    const nextTokens = new Set(
      extractCaptionTokens(value).map((token) => token.toLowerCase()),
    );
    const keptEmphasis = (edit?.emphasis ?? []).filter((token) =>
      nextTokens.has(token.toLowerCase()),
    );
    const next: PhraseEdit = {};
    if (value.trim().length > 0) next.text = value.slice(0, MAX_CAPTION_CHARS);
    if (keptEmphasis.length > 0) next.emphasis = keptEmphasis;
    onSetEdit(phrase.id, next.text !== undefined || next.emphasis !== undefined ? next : null);
  }

  function toggleEmphasis(token: string) {
    const key = token.toLowerCase();
    const current = edit?.emphasis ?? [];
    const exists = current.some((item) => item.toLowerCase() === key);
    const nextEmphasis = exists
      ? current.filter((item) => item.toLowerCase() !== key)
      : [...current, token].slice(0, MAX_EMPHASIS_WORDS);
    const next: PhraseEdit = {};
    if (edit?.text !== undefined) next.text = edit.text;
    if (nextEmphasis.length > 0) next.emphasis = nextEmphasis;
    onSetEdit(phrase.id, next.text !== undefined || next.emphasis !== undefined ? next : null);
  }

  function resetPhrase() {
    setDraft(null);
    onSetEdit(phrase.id, null);
  }

  return (
    <li
      className={cn(
        "rounded-[12px] border px-2.5 py-2",
        edited ? "border-accent/30 bg-accent-soft/30" : "border-line bg-white/55",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-mono text-[10px] leading-none text-faint">
            {String(index + 1).padStart(2, "0")}
          </span>
          {showTiming ? (
            canSeek && onSeek ? (
              <button
                type="button"
                onClick={() => onSeek(phrase.startMs)}
                className="font-mono text-[9.5px] tabular-nums text-muted underline decoration-line-strong underline-offset-2 hover:text-ink"
                title="Seek preview to this phrase"
              >
                {formatTimecode(phrase.startMs / 1000)}
              </button>
            ) : (
              <span className="font-mono text-[9.5px] tabular-nums text-muted">
                {formatTimecode(phrase.startMs / 1000)}
              </span>
            )
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {edited ? <Badge tone="accent">Edited</Badge> : null}
          {edited ? (
            <button
              type="button"
              onClick={resetPhrase}
              aria-label={`Reset phrase ${index + 1} to generated result`}
              title="Reset to generated"
              className="inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink"
            >
              <RotateCcw className="size-2.5" />
              Reset
            </button>
          ) : null}
        </div>
      </div>

      <input
        type="text"
        value={activeCaption}
        maxLength={MAX_CAPTION_CHARS}
        onChange={(event) => updateText(event.target.value)}
        onFocus={() => setDraft(phrase.caption)}
        onBlur={() => setDraft(null)}
        aria-label={`Phrase ${index + 1} text`}
        spellCheck={false}
        className="mt-1.5 w-full rounded-[9px] border border-line bg-white px-2.5 py-1.5 text-[12px] font-medium leading-4 text-ink transition-colors focus:border-ink/35"
      />

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className="mr-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-faint">
          Emphasis
        </span>
        {tokens.length > 0 ? (
          tokens.map((token) => {
            const selected = selectedEmphasis.has(token.toLowerCase());
            return (
              <button
                key={token.toLowerCase()}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleEmphasis(token)}
                title={
                  selected
                    ? "Remove emphasis override"
                    : `Make “${token}” the oversized word`
                }
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10.5px] font-medium leading-4 transition-colors",
                  selected
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-white/70 text-muted hover:border-ink/25 hover:text-ink",
                )}
              >
                {token}
              </button>
            );
          })
        ) : (
          <span className="text-[10.5px] text-faint">Type a caption first</span>
        )}
      </div>

      <p className="mt-1.5 truncate font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">
        Oversized word · {phrase.word}
      </p>
    </li>
  );
}

export function PhrasesControls({
  script,
  transcript,
  transcriptSource,
  phraseMode,
  phraseEdits,
  resolvedPhrases,
  hasClip,
  clipDurationMs,
  transcription,
  onUpdateScript,
  onSetPhraseMode,
  onSetPhraseEdit,
  onClearPhraseEdits,
  onSetupTranscription,
  onRetryTranscription,
  onCancelTranscription,
  onRefreshTranscription,
  onSeek,
}: PhrasesControlsProps) {
  const isTimed = hasClip && clipDurationMs > 0;
  const showGenerated = Boolean(transcript) && phraseMode === "auto";
  const manualPhrases = useMemo(
    () => planScriptPhrases(script, isTimed ? clipDurationMs : 0),
    [script, isTimed, clipDurationMs],
  );

  const transcriptText = transcript ? transcriptPlainText(transcript) : "";
  const generatedPhrases = showGenerated ? resolvedPhrases.phrases : [];
  const editCount = resolvedPhrases.editCount;
  const generatedShowTiming = showGenerated && generatedPhrases.length > 0;
  const canSeek = hasClip && isTimed && Boolean(onSeek);

  return (
    <div className="space-y-5">
      <TranscriptionStatus
        model={transcription}
        onSetup={onSetupTranscription}
        onRetry={onRetryTranscription}
        onCancel={onCancelTranscription}
        onRefresh={onRefreshTranscription}
      />

      {transcript ? (
        <div
          role="group"
          aria-label="Phrase source"
          className="grid grid-cols-2 gap-1 rounded-[12px] border border-line bg-paper-deep/70 p-1"
        >
          <button
            type="button"
            aria-pressed={showGenerated}
            onClick={() => onSetPhraseMode("auto")}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-[9px] px-2 text-[12px] font-medium leading-none transition-[background-color,color,box-shadow]",
              showGenerated
                ? "bg-white text-ink shadow-[0_1px_3px_rgba(12,12,13,0.14)]"
                : "text-muted hover:text-ink",
            )}
          >
            Generated phrases
          </button>
          <button
            type="button"
            aria-pressed={!showGenerated}
            onClick={() => onSetPhraseMode("manual")}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-[9px] px-2 text-[12px] font-medium leading-none transition-[background-color,color,box-shadow]",
              !showGenerated
                ? "bg-white text-ink shadow-[0_1px_3px_rgba(12,12,13,0.14)]"
                : "text-muted hover:text-ink",
            )}
          >
            Manual sheet
          </button>
        </div>
      ) : null}

      {showGenerated && transcript ? (
        <>
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-[12px] font-medium text-ink-soft">Generated transcript</p>
              <Badge tone="neutral" className="font-mono text-[10px]">
                {transcript.model}
              </Badge>
            </div>
            <div className="rounded-[14px] border border-line bg-white/65 px-3 py-2.5">
              <p
                data-testid="generated-transcript"
                className="max-h-[116px] overflow-y-auto text-[12px] leading-relaxed text-ink-soft"
              >
                {transcriptText}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-2 font-mono text-[9.5px] uppercase tracking-[0.08em] text-muted">
                <span>{transcript.language.toUpperCase()}</span>
                <span>· {countTranscriptWords(transcript)} words</span>
                {transcriptSource?.fileName ? (
                  <span className="min-w-0 truncate">· {transcriptSource.fileName}</span>
                ) : null}
              </div>
            </div>
            {!hasClip && transcriptSource?.fileName ? (
              <p className="mt-2 rounded-[10px] bg-paper-deep/55 px-3 py-2 text-[11px] leading-relaxed text-muted">
                Saved for {transcriptSource.fileName}. Import the same clip to preview these
                generated phrases over it with real speech timing.
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-ink-soft">Generated phrases</p>
                <p className="mt-0.5 text-[10.5px] leading-snug text-muted">
                  Edit a line or tap words to override emphasis. Timing stays locked to speech.
                </p>
              </div>
              {editCount > 0 ? (
                <button
                  type="button"
                  onClick={onClearPhraseEdits}
                  className={cn(MINI_BUTTON_CLASSES, "shrink-0 text-accent-deep hover:bg-accent-soft/60")}
                >
                  Reset {editCount} edit{editCount === 1 ? "" : "s"}
                </button>
              ) : null}
            </div>

            {generatedPhrases.length > 0 ? (
              <ol className="space-y-2" aria-label="Generated phrases">
                {generatedPhrases.map((phrase, index) => (
                  <GeneratedPhraseRow
                    key={phrase.id}
                    phrase={phrase}
                    index={index}
                    edit={phraseEdits[phrase.id]}
                    showTiming={generatedShowTiming}
                    canSeek={canSeek}
                    onSetEdit={onSetPhraseEdit}
                    onSeek={onSeek}
                  />
                ))}
              </ol>
            ) : (
              <div className="rounded-[14px] border border-dashed border-line-strong bg-white/35 px-3 py-3.5 text-center text-[11.5px] leading-relaxed text-muted">
                This transcript has no words to turn into phrases yet.
              </div>
            )}

            {hasClip && !transcription.clipMatchesTranscript ? (
              <p className="mt-2 rounded-[10px] bg-paper-deep/55 px-3 py-2 text-[11px] leading-relaxed text-muted">
                The generated phrases above belong to the saved transcript. They update the preview
                immediately; overlay timing follows this clip once its transcript is ready.
              </p>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <label htmlFor="studio-script" className="text-[12px] font-medium text-ink-soft">
                  Manual phrase sheet{transcript ? " · alternative" : ""}
                </label>
                {transcript ? (
                  <p className="mt-0.5 text-[10.5px] leading-snug text-muted">
                    Lines are spread evenly across the clip instead of using transcript timing.
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                {script.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onUpdateScript("")}
                    className={MINI_BUTTON_CLASSES}
                  >
                    Clear
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onUpdateScript(BILLBOARD_SCRIPT_EXAMPLE)}
                  aria-label="Load example phrase sheet"
                  className={MINI_BUTTON_CLASSES}
                >
                  Example
                </button>
              </div>
            </div>

            <textarea
              id="studio-script"
              value={script}
              onChange={(event) => onUpdateScript(event.target.value)}
              rows={5}
              maxLength={MAX_SCRIPT_CHARS}
              spellCheck={false}
              placeholder={BILLBOARD_SCRIPT_EXAMPLE}
              aria-describedby="studio-script-hint"
              className="min-h-[116px] w-full resize-y rounded-[14px] border border-line bg-white/70 px-3 py-2.5 text-[12.5px] leading-relaxed text-ink transition-colors placeholder:text-faint focus:border-ink/30"
            />

            <div className="mt-1.5 flex items-start justify-between gap-2">
              <p id="studio-script-hint" className="text-[11px] leading-relaxed text-muted">
                One phrase per line. Wrap a word in *asterisks* to choose the oversized word;
                otherwise the strongest word in the line is used.
              </p>
              <span className="shrink-0 pt-0.5 font-mono text-[10px] tabular-nums text-faint">
                {script.length}/{MAX_SCRIPT_CHARS}
              </span>
            </div>
          </div>

          {manualPhrases.length > 0 ? (
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-ink-soft">Planned manual phrases</p>
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                  {isTimed
                    ? `${manualPhrases.length} · ${formatTimecode(clipDurationMs / 1000)} · even`
                    : `${manualPhrases.length} ${manualPhrases.length === 1 ? "line" : "lines"}`}
                </span>
              </div>

              <ol className="space-y-1.5">
                {manualPhrases.map((phrase, index) => (
                  <li
                    key={phrase.id}
                    className="flex items-start gap-2 rounded-[12px] border border-line bg-white/55 px-2.5 py-2"
                  >
                    <span className="mt-px w-4 shrink-0 font-mono text-[10px] leading-4 text-faint">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium leading-4 text-ink" title={phrase.word}>
                        {phrase.word}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] leading-4 text-muted" title={phrase.caption}>
                        {phrase.caption}
                      </p>
                    </div>
                    {isTimed ? (
                      <span className="shrink-0 pt-px font-mono text-[9.5px] leading-4 tabular-nums text-muted">
                        {formatTimecode(phrase.startMs / 1000)}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>

              {!hasClip ? (
                <p className="mt-2 rounded-[10px] bg-paper-deep/55 px-3 py-2 text-[11px] leading-relaxed text-muted">
                  Import a clip to time these phrases and preview them in the type overlay.
                </p>
              ) : !isTimed ? (
                <p className="mt-2 rounded-[10px] bg-paper-deep/55 px-3 py-2 text-[11px] leading-relaxed text-muted">
                  Reading the clip duration to place these phrases…
                </p>
              ) : null}
            </div>
          ) : (
            <div className="rounded-[14px] border border-dashed border-line-strong bg-white/35 px-3.5 py-4 text-center">
              <p className="text-[12px] font-medium text-ink-soft">No phrases yet</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                Import a clip to generate phrases automatically, or write one phrase per line
                above as a manual sheet.
              </p>
            </div>
          )}
        </>
      )}

      <p className="rounded-[12px] bg-paper-deep/55 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
        {showGenerated
          ? "Generated phrases follow speech timing and dead-air cuts are planned automatically. Your text and emphasis edits update the live preview and the next generated MP4."
          : "Manual sheets are spread evenly across the loaded clip with no speech-based cutting. Use generated transcript phrases when the clip has spoken audio."}
      </p>
    </div>
  );
}
