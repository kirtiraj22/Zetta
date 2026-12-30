import { mkdir } from "node:fs/promises";
import path from "node:path";

/**
 * Local data directory layout.
 *
 * Defaults to `./.zetta` (ignored by git); override with ZETTA_DATA_DIR.
 * Models, the managed whisper.cpp engine and temporary work files never leave
 * this directory / this machine.
 */
export function getDataDir(): string {
  const configured = process.env.ZETTA_DATA_DIR?.trim();
  return path.resolve(
    /* turbopackIgnore: true */ configured || path.join(process.cwd(), ".zetta"),
  );
}

export function getWhisperRuntimeDir(): string {
  return path.join(getDataDir(), "runtime", "whisper");
}

export function getManagedWhisperRootDir(): string {
  return path.join(getWhisperRuntimeDir(), "whisper-bin-ubuntu-x64");
}

export function getManagedWhisperBinaryPath(): string {
  const executable = process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli";
  return path.join(getManagedWhisperRootDir(), executable);
}

export function getModelsDir(): string {
  return path.join(getDataDir(), "models");
}

export function getManagedModelPath(fileName: string): string {
  return path.join(getModelsDir(), fileName);
}

export function getTempDir(): string {
  return path.join(getDataDir(), "tmp");
}

export async function ensureDataDir(dir: string): Promise<string> {
  await mkdir(dir, { recursive: true });
  return dir;
}
