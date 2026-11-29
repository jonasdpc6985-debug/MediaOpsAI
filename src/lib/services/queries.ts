import { and, eq, sql, desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { addDays, daysInMonth, localParts } from "@/lib/domain/dates";
import { resultOf, accountScore } from "@/lib/domain/audit";
import { getSettings } from "./core";

export type AccountRow = Awaited<ReturnType<typeof accountOverview>>[number];

export async function accountOverview(userId: string) {
  const db = await getDb();
  const st = await getSettings(userId);
  const today = localParts(new Date(), st.timezone).date;
  const yesterday = addDays(today, -1);
  const monthStart = today.slice(0, 8) + "01";
  const from7 = addDays(today, -7);
  const accs = await db.select({ a: schema.adAccounts, c: schema.clients }).from(schema.adAccounts)
    .innerJoin(schema.clients, eq(schema.clients.id, schema.adAccounts.clientId)).where(eq(schema.clients.userId, userId)).orderBy(schema.clients.name);
  const agg = await db.select({
    id: schema.metricsDaily.adAccountId,
    mtd: sql<number>`coalesce(sum(case when ${schema.metricsDaily.date} >= ${monthStart} and ${schema.metricsDaily.date} <= ${yesterday} then ${schema.metricsDaily.spend} end),0)::float`,
    spend7: sql<number>`coalesce(sum(case when ${schema.metricsDaily.date} >= ${from7} and ${schema.metricsDaily.date} <= ${yesterday} then ${schema.metricsDaily.spend} end),0)::float`,
    leads7: sql<number>`coalesce(sum(case when ${schema.metricsDaily.date} >= ${from7} and ${schema.metricsDaily.date} <= ${yesterday} then ${schema.metricsDaily.leads} end),0)::float`,
    purchases7: sql<number>`coalesce(sum(case when ${schema.metricsDaily.date} >= ${from7} and ${schema.metricsDaily.date} <= ${yesterday} then ${schema.metricsDaily.purchases} end),0)::float`,
    revenue7: sql<number>`coalesce(sum(case when ${schema.metricsDaily.date} >= ${from7} and ${schema.metricsDaily.date} <= ${yesterday} then ${schema.metricsDaily.revenue} end),0)::float`,
    impressions7: sql<number>`coalesce(sum(case when ${schema.metricsDaily.date} >= ${from7} and ${schema.metricsDaily.date} <= ${yesterday} then ${schema.metricsDaily.impressions} end),0)::float`,
    clicks7: sql<number>`coalesce(sum(case when ${schema.metricsDaily.date} >= ${from7} and ${schema.metricsDaily.date} <= ${yesterday} then ${schema.metricsDaily.linkClicks} end),0)::float`,
  }).from(schema.metricsDaily).where(sql`${schema.metricsDaily.date} >= ${addDays(today, -40)}`).groupBy(schema.metricsDaily.adAccountId);
  const open = await db.select({ id: schema.findings.adAccountId, n: sql<number>`count(*)::int`, worst: sql<string>`min(case ${schema.findings.severity} when 'critical' then '0' when 'high' then '1' when 'medium' then '2' else '9' end)` })
    .from(schema.findings).where(and(eq(schema.findings.userId, userId), eq(schema.findings.status, "open"), sql`${schema.findings.severity} in ('critical','high','medium')`)).groupBy(schema.findings.adAccountId);
  const sev = await db.select({ id: schema.findings.adAccountId, severity: schema.findings.severity }).from(schema.findings)
    .where(and(eq(schema.findings.userId, userId), eq(schema.findings.status, "open")));
  const elapsed = Math.max(0, Number(yesterday.slice(8, 10)) * (yesterday >= monthStart ? 1 : 0));
  const dim = daysInMonth(today);
  return accs.map(({ a, c }) => {
    const m = agg.find((x) => x.id === a.id);
    const res = resultOf({ ...a, clientName: c.name, goalType: a.goalType ?? null } as any);
    const results7 = m ? (res.key === "leads" ? m.leads7 : m.purchases7) : 0;
    const cost7 = m && results7 > 0 ? m.spend7 / results7 : null;
    const roas7 = m && m.spend7 > 0 ? m.revenue7 / m.spend7 : null;
    const mtd = m?.mtd ?? 0;
    const daily = elapsed > 0 ? mtd / elapsed : 0;
    const projection = daily * dim;
    const o = open.find((x) => x.id === a.id);
    return {
      account: a, client: c, resultLabel: res.label, costLabel: res.costLabel, results7, cost7, roas7, spend7: m?.spend7 ?? 0,
      ctr7: m && m.impressions7 > 0 ? m.clicks7 / m.impressions7 : null,
      mtd, daily, projection, budgetDeviation: a.monthlyBudget ? projection / a.monthlyBudget - 1 : null,
      openIssues: o?.n ?? 0, worst: o ? ["critical", "high", "medium"][Number(o.worst)] ?? null : null,
      leads7: m?.leads7 ?? 0, purchases7: m?.purchases7 ?? 0, revenue7: m?.revenue7 ?? 0,
      health: accountScore(sev.filter((x) => x.id === a.id)),
    };
  });
}

export async function dailySeries(accountId: string, days = 30, tz = "America/Recife") {
  const db = await getDb();
  const today = localParts(new Date(), tz).date;
  return db.select({
    date: schema.metricsDaily.date,
    spend: sql<number>`sum(${schema.metricsDaily.spend})::float`,
    leads: sql<number>`sum(${schema.metricsDaily.leads})::float`,
    purchases: sql<number>`sum(${schema.metricsDaily.purchases})::float`,
    revenue: sql<number>`sum(${schema.metricsDaily.revenue})::float`,
    impressions: sql<number>`sum(${schema.metricsDaily.impressions})::float`,
    clicks: sql<number>`sum(${schema.metricsDaily.linkClicks})::float`,
  }).from(schema.metricsDaily).where(and(eq(schema.metricsDaily.adAccountId, accountId), sql`${schema.metricsDaily.date} >= ${addDays(today, -days)}`))
    .groupBy(schema.metricsDaily.date).orderBy(schema.metricsDaily.date);
}

export async function campaignTable(accountId: string, tz = "America/Recife") {
  const db = await getDb();
  const today = localParts(new Date(), tz).date;
  return db.select({
    campaignId: schema.metricsDaily.campaignId, name: sql<string>`max(${schema.metricsDaily.campaignName})`,
    spend: sql<number>`sum(${schema.metricsDaily.spend})::float`, impressions: sql<number>`sum(${schema.metricsDaily.impressions})::float`,
    clicks: sql<number>`sum(${schema.metricsDaily.linkClicks})::float`, leads: sql<number>`sum(${schema.metricsDaily.leads})::float`,
    purchases: sql<number>`sum(${schema.metricsDaily.purchases})::float`, revenue: sql<number>`sum(${schema.metricsDaily.revenue})::float`,
  }).from(schema.metricsDaily).where(and(eq(schema.metricsDaily.adAccountId, accountId), sql`${schema.metricsDaily.date} >= ${addDays(today, -7)} and ${schema.metricsDaily.date} < ${today}`))
    .groupBy(schema.metricsDaily.campaignId).orderBy(desc(sql`sum(${schema.metricsDaily.spend})`));
}

/** "O que fazer hoje": achados críticos/altos, aprovações pendentes e tarefas do ClickUp vencendo hoje ou atrasadas. */
export async function todayAgenda(userId: string, endOfToday: Date) {
  const db = await getDb();
  const finds = await db.select({ f: schema.findings, c: schema.clients }).from(schema.findings)
    .innerJoin(schema.clients, eq(schema.clients.id, schema.findings.clientId))
    .where(and(eq(schema.findings.userId, userId), eq(schema.findings.status, "open"), sql`${schema.findings.severity} in ('critical','high')`))
    .orderBy(sql`case ${schema.findings.severity} when 'critical' then 0 else 1 end`, desc(schema.findings.lastSeen)).limit(6);
  const appr = await db.select({ a: schema.approvals, c: schema.clients }).from(schema.approvals)
    .leftJoin(schema.clients, eq(schema.clients.id, schema.approvals.clientId))
    .where(and(eq(schema.approvals.userId, userId), eq(schema.approvals.status, "pending"))).limit(4);
  const tasks = await db.select().from(schema.clickupTasks)
    .where(and(eq(schema.clickupTasks.userId, userId), eq(schema.clickupTasks.closed, false), sql`${schema.clickupTasks.dueDate} is not null and ${schema.clickupTasks.dueDate} <= ${endOfToday}`))
    .orderBy(schema.clickupTasks.dueDate).limit(6);
  return { finds, appr, tasks };
}
