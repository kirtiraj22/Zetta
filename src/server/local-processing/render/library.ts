import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RenderRecord } from "@/features/studio/types";
import { getDataDir } from "../paths";

const RENDER_ID_PATTERN = /^r-[a-z0-9-]{6,64}$/;

export function getRendersDir(): string {
  return path.join(getDataDir(), "renders");
}

export async function ensureRendersDir(): Promise<string> {
  const dir = getRendersDir();
  await mkdir(dir, { recursive: true });
  return dir;
}

export function isValidRenderId(id: string): boolean {
  return RENDER_ID_PATTERN.test(id);
}

export function getRenderFilePath(id: string): string {
  return path.join(getRendersDir(), `${id}.mp4`);
}

export function getRenderRecordPath(id: string): string {
  return path.join(getRendersDir(), `${id}.json`);
}

function isRenderRecord(value: unknown): value is RenderRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    isValidRenderId(record.id) &&
    typeof record.fileName === "string" &&
    typeof record.url === "string" &&
    typeof record.styleId === "string" &&
    typeof record.styleName === "string" &&
    typeof record.createdAt === "string" &&
    typeof record.durationMs === "number" &&
    typeof record.width === "number" &&
    typeof record.height === "number" &&
    typeof record.fps === "number" &&
    typeof record.sizeBytes === "number" &&
    typeof record.specHash === "string"
  );
}

export async function saveRenderRecord(record: RenderRecord): Promise<void> {
  if (!isValidRenderId(record.id)) throw new Error("Invalid render id.");
  const dir = await ensureRendersDir();
  const target = getRenderRecordPath(record.id);
  const temp = path.join(dir, `.${record.id}.${Date.now()}.json`);
  await writeFile(temp, JSON.stringify(record, null, 2), "utf8");
  await rename(temp, target);
}

export async function getRenderRecord(id: string): Promise<RenderRecord | null> {
  if (!isValidRenderId(id)) return null;
  try {
    const raw = await readFile(getRenderRecordPath(id), "utf8");
    const parsed: unknown = JSON.parse(raw);
    return isRenderRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function listRenderRecords(): Promise<RenderRecord[]> {
  let dir: string;
  try {
    dir = await ensureRendersDir();
  } catch {
    return [];
  }
  const entries = await readdir(/* turbopackIgnore: true */ dir);
  const records: RenderRecord[] = [];
  for (const entry of entries) {
    if (!entry.endsWith(".json") || entry.startsWith(".")) continue;
    const id = entry.slice(0, -5);
    if (!isValidRenderId(id)) continue;
    try {
      const raw = await readFile(path.join(dir, entry), "utf8");
      const parsed: unknown = JSON.parse(raw);
      if (!isRenderRecord(parsed)) continue;
      const fileStats = await stat(getRenderFilePath(id));
      if (!fileStats.isFile() || fileStats.size === 0) continue;
      records.push(parsed);
    } catch {
      // Skip stale metadata.
    }
  }
  records.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return records;
}

export async function deleteRenderRecord(id: string): Promise<boolean> {
  if (!isValidRenderId(id)) return false;
  let removed = false;
  for (const target of [getRenderRecordPath(id), getRenderFilePath(id)]) {
    try {
      await unlink(target);
      removed = true;
    } catch {
      // Missing file is fine.
    }
  }
  return removed;
}
