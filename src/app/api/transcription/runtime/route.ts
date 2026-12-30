import { connection } from "next/server";
import { getTranscriptionRuntimeStatus } from "@/server/local-processing/runtime";

export async function GET() {
  await connection();
  return Response.json(getTranscriptionRuntimeStatus(), {
    headers: { "Cache-Control": "no-store" },
  });
}
