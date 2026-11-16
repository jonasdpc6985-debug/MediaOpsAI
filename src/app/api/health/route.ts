import { getRaw } from "@/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try { await (await getRaw()).query("SELECT 1"); return Response.json({ ok: true, scheduler: process.env.SCHEDULER_ENABLED === "true" }); }
  catch (e) { return Response.json({ ok: false, error: (e as Error).message }, { status: 500 }); }
}
