import { tick } from "@/lib/services/routine";
import { safeEqual } from "@/lib/crypto";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Para agendadores externos (Vercel Cron, n8n, crontab): chame a cada minuto com Authorization: Bearer CRON_SECRET. */
export async function GET(req: Request) {
  const s = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!s || !safeEqual(got, s)) return new Response("unauthorized", { status: 401 });
  await tick();
  return Response.json({ ok: true, at: new Date().toISOString() });
}
