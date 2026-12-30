import { setupLocalTranscriptionRuntime, SetupError } from "@/server/local-processing/provision";
import { getTranscriptionRuntimeStatus } from "@/server/local-processing/runtime";
import { createNdjsonResponse } from "@/server/local-processing/stream-response";
import { isAbortError } from "@/server/local-processing/run-process";
import type { SetupStreamEvent } from "@/features/processing/contracts";

export async function POST(request: Request) {
  return createNdjsonResponse<SetupStreamEvent>({
    requestSignal: request.signal,
    run: async (emit, signal) => {
      try {
        const runtime = await setupLocalTranscriptionRuntime({ signal, emit });
        emit({ type: "complete", runtime });
      } catch (error) {
        if (signal.aborted || isAbortError(error)) return;
        const code = error instanceof SetupError ? error.code : "setup-failed";
        emit({
          type: "error",
          code,
          message:
            error instanceof Error
              ? error.message
              : "Local transcription setup failed.",
          runtime: getTranscriptionRuntimeStatus(),
        });
      }
    },
  });
}
