import { and, eq, gt, desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Settings } from "@/db/schema";

export async function logActivity(e: { userId?: string | null; actor: "system" | "user" | "external"; action: string; clientId?: string | null; entity?: string; details?: Record<string, unknown> }) {
  const db = await getDb();
  await db.insert(schema.activityLog).values({ userId: e.userId ?? null, actor: e.actor, action: e.action, clientId: e.clientId ?? null, entity: e.entity, details: e.details ?? {} });
}

export async function getSettings(userId: string): Promise<Settings> {
  const db = await getDb();
  const [s] = await db.select().from(schema.settings).where(eq(schema.settings.userId, userId));
  if (s) return s;
  const raw = await (await import("@/db")).getRaw();
  await raw.query(`INSERT INTO settings (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [userId]);
  const [s2] = await db.select().from(schema.settings).where(eq(schema.settings.userId, userId));
  return s2;
}

/** Cria notificação no app (e envia ao webhook configurado), evitando repetição do mesmo fingerprint em 24h. */
export async function notify(userId: string, n: { kind: string; severity: string; title: string; body: string; link?: string; fingerprint?: string; force?: boolean }) {
  const db = await getDb();
  if (n.fingerprint && !n.force) {
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const [dup] = await db.select({ id: schema.notifications.id }).from(schema.notifications)
      .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.fingerprint, n.fingerprint), gt(schema.notifications.createdAt, since))).limit(1);
    if (dup) return false;
  }
  await db.insert(schema.notifications).values({ userId, kind: n.kind, severity: n.severity, title: n.title, body: n.body, link: n.link, fingerprint: n.fingerprint });
  const s = await getSettings(userId);
  if (s.notifyWebhookUrl) {
    const url = n.link && process.env.APP_URL ? `${process.env.APP_URL}${n.link}` : undefined;
    // Formato compatível com Slack/Discord/n8n/Make (campos "text" e "content").
    const text = `*${n.title}*\n${n.body}${url ? `\n${url}` : ""}`;
    await fetch(s.notifyWebhookUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, content: text, ...n, url }) })
      .catch((e) => logActivity({ userId, actor: "system", action: "notification.webhook_failed", details: { error: String(e) } }));
  }
  return true;
}

export async function latestDailyRun(userId: string) {
  const db = await getDb();
  const [r] = await db.select().from(schema.routineRuns)
    .where(and(eq(schema.routineRuns.userId, userId), eq(schema.routineRuns.kind, "daily"))).orderBy(desc(schema.routineRuns.startedAt)).limit(1);
  return r ?? null;
}
