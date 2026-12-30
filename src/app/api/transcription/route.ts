import type { TranscriptionHttpError } from "@/features/processing/contracts";
import { getTranscriptionRuntimeStatus } from "@/server/local-processing/runtime";
import { createNdjsonResponse } from "@/server/local-processing/stream-response";
import {
  MAX_SOURCE_BYTES,
  runLocalTranscription,
} from "@/server/local-processing/transcribe";

function decodeFileName(header: string | null): string | null {
  if (!header) return null;
  try {
    return decodeURIComponent(header);
  } catch {
    return header;
  }
}

export async function POST(request: Request) {
  const runtime = getTranscriptionRuntimeStatus();
  if (!runtime.ready) {
    const body: TranscriptionHttpError = {
      error: {
        code: "runtime-not-ready",
        message:
          runtime.issues[0]?.message ??
          "Local transcription is not set up on this machine yet.",
        runtime,
      },
    };
    return Response.json(body, {
      status: 409,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const rawContentLength = request.headers.get("content-length");
  const parsedLength = rawContentLength ? Number.parseInt(rawContentLength, 10) : Number.NaN;
  const contentLength = Number.isFinite(parsedLength) && parsedLength >= 0 ? parsedLength : null;
  if (contentLength !== null && contentLength > MAX_SOURCE_BYTES) {
    const body: TranscriptionHttpError = {
      error: {
        code: "source-too-large",
        message: `This clip is larger than the ${Math.round(MAX_SOURCE_BYTES / (1024 * 1024))} MB local transcription limit.`,
      },
    };
    return Response.json(body, {
      status: 413,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const fileName = decodeFileName(request.headers.get("x-zetta-filename"));
  return createNdjsonResponse({
    requestSignal: request.signal,
    run: (emit, signal) =>
      runLocalTranscription({
        body: request.body,
        fileName,
        contentLength,
        signal,
        emit,
      }),
  });
}
