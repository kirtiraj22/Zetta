import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { connection } from "next/server";
import {
  getRenderFilePath,
  getRenderRecord,
  isValidRenderId,
} from "@/server/local-processing/render/library";

function parseRange(
  header: string,
  size: number,
): { start: number; end: number } | "invalid" {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return "invalid";
  const startRaw = match[1];
  const endRaw = match[2];
  if (!startRaw && !endRaw) return "invalid";
  if (!startRaw) {
    const suffix = Number.parseInt(endRaw, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number.parseInt(startRaw, 10);
  const end = endRaw ? Number.parseInt(endRaw, 10) : size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return "invalid";
  }
  return { start, end: Math.min(end, size - 1) };
}

function baseHeaders(size: number, fileName: string): HeadersInit {
  const asciiName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Content-Disposition": `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    "Cache-Control": "private, max-age=31536000, immutable",
  };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();
  const { id } = await params;
  if (!isValidRenderId(id)) {
    return new Response("Not found", { status: 404 });
  }
  const record = await getRenderRecord(id);
  if (!record) return new Response("Not found", { status: 404 });

  const filePath = getRenderFilePath(id);
  let size = 0;
  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) return new Response("Not found", { status: 404 });
    size = fileStat.size;
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const headers = new Headers(baseHeaders(size, record.fileName));
  const range = request.headers.get("range");
  if (range) {
    const parsed = parseRange(range, size);
    if (parsed === "invalid") {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    const { start, end } = parsed;
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    const nodeStream = createReadStream(filePath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
    return new Response(webStream, { status: 206, headers });
  }

  headers.set("Content-Length", String(size));
  const nodeStream = createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
  return new Response(webStream, { status: 200, headers });
}

export async function HEAD(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();
  const { id } = await params;
  if (!isValidRenderId(id)) return new Response(null, { status: 404 });
  const record = await getRenderRecord(id);
  if (!record) return new Response(null, { status: 404 });
  try {
    const fileStat = await stat(getRenderFilePath(id));
    const headers = new Headers(baseHeaders(fileStat.size, record.fileName));
    headers.set("Content-Length", String(fileStat.size));
    return new Response(null, { status: 200, headers });
  } catch {
    return new Response(null, { status: 404 });
  }
}
