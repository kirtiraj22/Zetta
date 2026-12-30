/**
 * Small NDJSON streaming response helper shared by the local processing
 * routes. The producer keeps running until `run` settles or the client
 * cancels/disconnects; cancellation aborts the signal passed to child
 * processes and downloads.
 */
export function createNdjsonResponse<T>({
  requestSignal,
  run,
}: {
  requestSignal: AbortSignal;
  run: (emit: (event: T) => void, signal: AbortSignal) => Promise<void>;
}): Response {
  const encoder = new TextEncoder();
  const abort = new AbortController();
  let closed = false;

  const onRequestAbort = () => {
    abort.abort();
  };
  if (requestSignal.aborted) abort.abort();
  else requestSignal.addEventListener("abort", onRequestAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: T) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      void run(emit, abort.signal)
        .catch(() => undefined)
        .finally(() => {
          requestSignal.removeEventListener("abort", onRequestAbort);
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {
            // The client may already have closed the stream.
          }
        });
    },
    cancel() {
      closed = true;
      abort.abort();
      requestSignal.removeEventListener("abort", onRequestAbort);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
