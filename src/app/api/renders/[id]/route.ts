import { connection } from "next/server";
import {
  deleteRenderRecord,
  isValidRenderId,
} from "@/server/local-processing/render/library";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();
  const { id } = await params;
  if (!isValidRenderId(id)) {
    return Response.json({ error: { code: "invalid-id", message: "Unknown render id." } }, { status: 400 });
  }
  const removed = await deleteRenderRecord(id);
  if (!removed) {
    return Response.json({ error: { code: "not-found", message: "Render not found." } }, { status: 404 });
  }
  return Response.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
}
