/** Dados de DEMONSTRAÇÃO, sempre marcados com is_demo=true e exibidos com selo no app. */
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { addDays, localParts } from "@/lib/domain/dates";
import { getSettings, logActivity } from "./core";
import { runAudit } from "./audit-run";

type Scenario = "healthy" | "no_delivery" | "cpl_high" | "scale" | "overspend";

const DEMO = [
  { name: "Demo · Pizzaria Bella", aliases: ["bella", "pizzaria bella"], niche: "Restaurante", scenario: "cpl_high" as Scenario, goal: 18, budget: 4500, objective: "leads" },
  { name: "Demo · Clínica Sorriso", aliases: ["sorriso"], niche: "Odontologia", scenario: "no_delivery" as Scenario, goal: 35, budget: 6000, objective: "leads" },
  { name: "Demo · Academia Pulse", aliases: ["pulse"], niche: "Fitness", scenario: "scale" as Scenario, goal: 25, budget: 5000, objective: "leads" },
  { name: "Demo · Loja Aurora", aliases: ["aurora"], niche: "E-commerce", scenario: "overspend" as Scenario, goal: 4, budget: 9000, objective: "sales" },
];

function rng(seed: number) { return () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; }

export async function seedDemo(userId: string) {
  const db = await getDb();
  await removeDemo(userId);
  const st = await getSettings(userId);
  const today = localParts(new Date(), st.timezone).date;
  let k = 1;
  for (const d of DEMO) {
    const [c] = await db.insert(schema.clients).values({ userId, name: d.name, aliases: d.aliases, niche: d.niche, region: "Recife/PE", isDemo: true,
      notes: "Cliente fictício para demonstração." }).returning();
    const sales = d.objective === "sales";
    const [a] = await db.insert(schema.adAccounts).values({ clientId: c.id, platform: "meta", externalId: `demo${k++}${Date.now() % 100000}`, name: `${d.name} — Meta`,
      objective: d.objective as any, goalType: sales ? "ROAS" : "CPL", goalValue: d.goal, monthlyBudget: d.budget, currency: "BRL", isDemo: true, lastSyncAt: new Date(), accountStatus: "ACTIVE" }).returning();
    const r = rng(k * 7919);
    const camps = [{ id: `${a.id.slice(0, 6)}-c1`, name: sales ? "Vendas | Catálogo" : "Leads | Formulário" }, { id: `${a.id.slice(0, 6)}-c2`, name: sales ? "Remarketing | 30d" : "Leads | WhatsApp" }];
    const rows: (typeof schema.metricsDaily.$inferInsert)[] = [];
    for (let i = 35; i >= 1; i--) {
      const date = addDays(today, -i);
      for (const [ci, cp] of camps.entries()) {
        let spend = (d.budget / 30 / 2) * (0.85 + r() * 0.3);
        if (d.scenario === "overspend") spend *= 1.6;
        let impressions = Math.round(spend * (55 + r() * 15));
        const reach = Math.round(impressions / (1.6 + r() * 0.4 + (d.scenario === "cpl_high" && i <= 7 ? 1.8 : 0)));
        let clicks = Math.round(impressions * (0.011 + r() * 0.004));
        let cpl = d.goal * (0.85 + r() * 0.25);
        if (d.scenario === "cpl_high" && i <= 7) cpl = d.goal * (1.7 + r() * 0.3);
        if (d.scenario === "scale" && ci === 0) cpl = d.goal * (0.5 + r() * 0.1);
        let leads = sales ? 0 : Math.max(0, Math.round(spend / cpl));
        let purchases = sales ? Math.max(0, Math.round(spend / 45)) : 0;
        let revenue = sales ? purchases * (130 + r() * 40) : 0;
        if (d.scenario === "no_delivery" && ci === 0 && i === 1) { spend = 0; impressions = 0; clicks = 0; leads = 0; purchases = 0; revenue = 0; }
        rows.push({ adAccountId: a.id, date, campaignId: cp.id, campaignName: cp.name, spend: Math.round(spend * 100) / 100, impressions, reach,
          linkClicks: clicks, leads, purchases, revenue: Math.round(revenue * 100) / 100, isDemo: true });
      }
    }
    await db.insert(schema.metricsDaily).values(rows);
    await db.insert(schema.accountSnapshots).values({ adAccountId: a.id, accountStatus: "ACTIVE", isDemo: true,
      paymentIssue: null,
      disapprovedAds: d.scenario === "no_delivery" ? [{ id: "demo-ad-1", name: "Anúncio Clareamento — Antes e depois", campaignId: camps[0].id, reason: "Saúde e aparência" }] : [],
      activeCampaigns: camps.map((cp) => ({ id: cp.id, name: cp.name, status: "ACTIVE", dailyBudget: Math.round(d.budget / 30 / 2) })) });
  }
  await logActivity({ userId, actor: "user", action: "demo.seeded" });
  await runAudit(userId);
}

export async function removeDemo(userId: string) {
  const db = await getDb();
  const ids = (await db.select({ id: schema.clients.id }).from(schema.clients).where(and(eq(schema.clients.userId, userId), eq(schema.clients.isDemo, true)))).map((r) => r.id);
  if (ids.length) await db.delete(schema.clients).where(inArray(schema.clients.id, ids));
}
