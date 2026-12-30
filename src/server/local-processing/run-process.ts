import { spawn, type ChildProcess } from "node:child_process";

const OUTPUT_TAIL_LIMIT = 64 * 1024;
const KILL_GRACE_MS = 1500;

export class ProcessAbortError extends Error {
  readonly code = "ABORT_ERR";

  constructor() {
    super("Process aborted");
    this.name = "AbortError";
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof ProcessAbortError ||
    (error instanceof Error &&
      (error.name === "AbortError" || (error as { code?: unknown }).code === "ABORT_ERR"))
  );
}

export interface RunProcessOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
}

export interface RunProcessResult {
  code: number;
  stdout: string;
  stderr: string;
}

function appendTail(current: string, chunk: string): string {
  const next = current + chunk;
  return next.length > OUTPUT_TAIL_LIMIT ? next.slice(-OUTPUT_TAIL_LIMIT) : next;
}

/**
 * Spawn a local process without a shell, capture bounded output tails and
 * terminate it when the caller's AbortSignal fires.
 */
export function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions = {},
): Promise<RunProcessResult> {
  const { cwd, env = process.env, signal, onStdout, onStderr } = options;

  if (signal?.aborted) return Promise.reject(new ProcessAbortError());

  return new Promise<RunProcessResult>((resolve, reject) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    let aborted = false;
    let killTimer: NodeJS.Timeout | null = null;

    const child: ChildProcess = spawn(command, [...args], {
      cwd,
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const cleanup = () => {
      if (killTimer) clearTimeout(killTimer);
      signal?.removeEventListener("abort", handleAbort);
    };

    const finish = (error: Error | null, result?: RunProcessResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else if (result) resolve(result);
    };

    function handleAbort() {
      if (aborted || settled) return;
      aborted = true;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
        }
      }, KILL_GRACE_MS);
      killTimer.unref();
    }

    signal?.addEventListener("abort", handleAbort, { once: true });

    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout = appendTail(stdout, chunk);
      try {
        onStdout?.(chunk);
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr = appendTail(stderr, chunk);
      try {
        onStderr?.(chunk);
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    });

    child.on("error", (error) => {
      finish(
        new Error(
          error.message.includes("ENOENT")
            ? `Could not start ${command}: executable not found.`
            : `Could not start ${command}: ${error.message}`,
        ),
      );
    });

    child.on("close", (code) => {
      if (aborted) {
        finish(new ProcessAbortError());
        return;
      }
      finish(null, { code: code ?? -1, stdout, stderr });
    });
  });
}
