/** Coleta de dados das contas de anúncios (Meta/Google) e gravação idempotente (upsert). */
import { eq, sql, and, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AdAccount } from "@/db/schema";
import * as meta from "@/lib/integrations/meta";
import * as google from "@/lib/integrations/google";
import { getCreds, getIntegration, markError } from "@/lib/integrations/store";
import { addDays, localParts } from "@/lib/domain/dates";
import { logActivity } from "./core";

export type SyncResult = { accountId: string; name: string; ok: boolean; error?: string; rows?: number };

type Row = typeof schema.metricsDaily.$inferInsert;

async function upsertRows(rows: Row[]) {
  if (!rows.length) return;
  const db = await getDb();
  for (let i = 0; i < rows.length; i += 500) {
    await db.insert(schema.metricsDaily).values(rows.slice(i, i + 500)).onConflictDoUpdate({
      target: [schema.metricsDaily.adAccountId, schema.metricsDaily.date, schema.metricsDaily.campaignId],
      set: {
        campaignName: sql`excluded.campaign_name`, campaignStatus: sql`excluded.campaign_status`, spend: sql`excluded.spend`,
        impressions: sql`excluded.impressions`, reach: sql`excluded.reach`, linkClicks: sql`excluded.link_clicks`,
        landingPageViews: sql`excluded.landing_page_views`, leads: sql`excluded.leads`, checkouts: sql`excluded.checkouts`,
        purchases: sql`excluded.purchases`, revenue: sql`excluded.revenue`, collectedAt: sql`now()`,
      },
    });
  }
}

export async function syncAccount(userId: string, acc: AdAccount, tz: string): Promise<SyncResult> {
  if (acc.isDemo) return { accountId: acc.id, name: acc.name, ok: true, rows: 0 };
  const db = await getDb();
  const today = localParts(new Date(), tz).date;
  // Primeira coleta: 35 dias. Depois: 7 dias (atribuição das plataformas ainda ajusta dias recentes).
  const since = addDays(today, acc.lastSyncAt ? -7 : -35);
  try {
    let rows: Row[] = [];
    if (acc.platform === "meta") {
      const c = await getCreds(userId, "meta");
      if (!c) throw new Error("Integração Meta não conectada");
      const [ins, snap] = await Promise.all([meta.dailyInsights(c.accessToken, acc.externalId, since, today), meta.accountSnapshot(c.accessToken, acc.externalId)]);
      rows = ins.map((r) => ({ adAccountId: acc.id, date: r.date, campaignId: r.campaignId, campaignName: r.campaignName, campaignStatus: null,
        spend: r.spend, impressions: r.impressions, reach: r.reach, linkClicks: r.linkClicks, landingPageViews: r.landingPageViews,
        leads: r.leads, checkouts: r.checkouts, purchases: r.purchases, revenue: r.revenue }));
      await db.insert(schema.accountSnapshots).values({ adAccountId: acc.id, accountStatus: snap.accountStatus, paymentIssue: snap.paymentIssue,
        disapprovedAds: snap.disapprovedAds, activeCampaigns: snap.activeCampaigns, spendCap: snap.spendCap, amountSpent: snap.amountSpent });
      await db.update(schema.adAccounts).set({ accountStatus: snap.accountStatus, currency: snap.currency }).where(eq(schema.adAccounts.id, acc.id));
    } else {
      const c = await getCreds(userId, "google");
      if (!c) throw new Error("Integração Google não conectada");
      const login = c.loginCustomerId || process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || undefined;
      const [ins, snap] = await Promise.all([google.adsDaily(c.refreshToken, acc.externalId, since, today, login), google.adsSnapshot(c.refreshToken, acc.externalId, login)]);
      // Google Ads: "conversões" mapeadas para leads ou compras conforme objetivo da conta.
      const isSales = acc.objective === "sales" || acc.goalType === "ROAS";
      rows = ins.map((r) => ({ adAccountId: acc.id, date: r.date, campaignId: r.campaignId, campaignName: r.campaignName, campaignStatus: r.campaignStatus,
        spend: r.spend, impressions: r.impressions, reach: null, linkClicks: r.linkClicks, landingPageViews: null,
        leads: isSales ? 0 : r.conversions, purchases: isSales ? r.conversions : 0, revenue: r.revenue }));
      await db.insert(schema.accountSnapshots).values({ adAccountId: acc.id, accountStatus: snap.accountStatus ?? null, paymentIssue: null,
        disapprovedAds: snap.disapprovedAds, activeCampaigns: snap.activeCampaigns });
      await db.update(schema.adAccounts).set({ accountStatus: snap.accountStatus ?? null, currency: snap.currency ?? acc.currency }).where(eq(schema.adAccounts.id, acc.id));
    }
    await upsertRows(rows);
    await db.update(schema.adAccounts).set({ lastSyncAt: new Date(), lastSyncError: null }).where(eq(schema.adAccounts.id, acc.id));
    return { accountId: acc.id, name: acc.name, ok: true, rows: rows.length };
  } catch (e) {
    const msg = (e as Error).message;
    await db.update(schema.adAccounts).set({ lastSyncError: msg }).where(eq(schema.adAccounts.id, acc.id));
    if (/autentica|token/i.test(msg)) await markError(userId, acc.platform === "meta" ? "meta" : "google", msg);
    await logActivity({ userId, actor: "system", action: "sync.failed", clientId: acc.clientId, entity: acc.id, details: { error: msg } });
    return { accountId: acc.id, name: acc.name, ok: false, error: msg };
  }
}

export async function userAccounts(userId: string) {
  const db = await getDb();
  const rows = await db.select({ a: schema.adAccounts, c: schema.clients }).from(schema.adAccounts)
    .innerJoin(schema.clients, eq(schema.clients.id, schema.adAccounts.clientId)).where(eq(schema.clients.userId, userId));
  return rows;
}

/** Sincroniza todas as contas com concorrência limitada (respeita rate limits). */
export async function syncAll(userId: string, tz: string, concurrency = 4, onlyIds?: string[]) {
  const all = (await userAccounts(userId)).map((r) => r.a).filter((a) => !onlyIds || onlyIds.includes(a.id));
  const results: SyncResult[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (i < all.length) { const a = all[i++]; results.push(await syncAccount(userId, a, tz)); }
  }));
  return results;
}

export async function integrationReady(userId: string, provider: "meta" | "google") {
  const i = await getIntegration(userId, provider);
  return i?.status === "connected";
}

export async function metricsFor(accountIds: string[], from: string) {
  if (!accountIds.length) return [];
  const db = await getDb();
  return db.select().from(schema.metricsDaily)
    .where(and(inArray(schema.metricsDaily.adAccountId, accountIds), sql`${schema.metricsDaily.date} >= ${from}`));
}
