import { getDb, schema } from "@/db";
import { hmacSha256Hex, safeEqual } from "@/lib/crypto";
import { decryptJson } from "@/lib/crypto";
import { syncClickup } from "@/lib/services/clickup-sync";
import { eq } from "drizzle-orm";
export const dynamic = "force-dynamic";

/** Recebe eventos do ClickUp; valida assinatura HMAC e dispara sincronização das tarefas do usuário. */
export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("x-signature") ?? "";
  const db = await getDb();
  const rows = await db.select().from(schema.integrations).where(eq(schema.integrations.provider, "clickup"));
  for (const r of rows) {
    const enc = (r.meta as any)?.webhookSecretEnc as string | undefined;
    if (!enc) continue;
    const secret = decryptJson<string>(enc);
    if (safeEqual(hmacSha256Hex(secret, body), sig)) {
      syncClickup(r.userId).catch((e) => console.error("[clickup webhook]", e));
      return Response.json({ ok: true });
    }
  }
  return new Response("invalid signature", { status: 401 });
}
