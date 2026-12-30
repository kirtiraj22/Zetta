import { connection } from "next/server";
import { listRenderRecords } from "@/server/local-processing/render/library";

export async function GET() {
  await connection();
  const renders = await listRenderRecords();
  return Response.json(
    { renders },
    { headers: { "Cache-Control": "no-store" } },
  );
}
