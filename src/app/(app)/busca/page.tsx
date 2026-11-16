import Link from "next/link";
import { and, eq, ilike, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { Card, PageHeader, Badge, SeverityBadge, Empty } from "@/components/ui";

export default async function Search({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const u = await requireUser();
  const db = await getDb();
  const term = `%${q.trim()}%`;
  const has = q.trim().length >= 2;
  const clients = has ? await db.select().from(schema.clients).where(and(eq(schema.clients.userId, u.id), or(ilike(schema.clients.name, term), ilike(schema.clients.niche, term), ilike(schema.clients.products, term), sql`${schema.clients.aliases}::text ilike ${term}`))).limit(20) : [];
  const accounts = has ? await db.select({ a: schema.adAccounts, c: schema.clients }).from(schema.adAccounts).innerJoin(schema.clients, eq(schema.clients.id, schema.adAccounts.clientId)).where(and(eq(schema.clients.userId, u.id), or(ilike(schema.adAccounts.name, term), ilike(schema.adAccounts.externalId, term), ilike(schema.adAccounts.product, term)))).limit(20) : [];
  const campaigns = has ? await db.selectDistinct({ id: schema.metricsDaily.campaignId, name: schema.metricsDaily.campaignName, acc: schema.metricsDaily.adAccountId }).from(schema.metricsDaily).innerJoin(schema.adAccounts, eq(schema.adAccounts.id, schema.metricsDaily.adAccountId)).innerJoin(schema.clients, eq(schema.clients.id, schema.adAccounts.clientId)).where(and(eq(schema.clients.userId, u.id), ilike(schema.metricsDaily.campaignName, term))).limit(20) : [];
  const tasks = has ? await db.select().from(schema.clickupTasks).where(and(eq(schema.clickupTasks.userId, u.id), or(ilike(schema.clickupTasks.name, term), ilike(schema.clickupTasks.description, term)))).limit(20) : [];
  const findings = has ? await db.select().from(schema.findings).where(and(eq(schema.findings.userId, u.id), or(ilike(schema.findings.title, term), ilike(schema.findings.what, term)))).limit(20) : [];
  const total = clients.length + accounts.length + campaigns.length + tasks.length + findings.length;
  const Sec = ({ t, children, n }: { t: string; n: number; children: React.ReactNode }) => n ? <Card title={`${t} (${n})`}><ul className="space-y-2 text-sm">{children}</ul></Card> : null;
  return (
    <>
      <PageHeader title="Busca" subtitle={has ? `${total} resultado(s) para “${q}”` : "Digite ao menos 2 caracteres na barra superior."} />
      {has && total === 0 && <Card><Empty title="Nada encontrado" /></Card>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Sec t="Clientes" n={clients.length}>{clients.map((c) => <li key={c.id}><Link className="link" href={`/clientes/${c.id}`}>{c.name}</Link> <span className="text-ink-mute">{c.niche}</span></li>)}</Sec>
        <Sec t="Contas" n={accounts.length}>{accounts.map(({ a, c }) => <li key={a.id}><Link className="link" href={`/contas/${a.id}`}>{a.name}</Link> <span className="text-ink-mute">{c.name}</span></li>)}</Sec>
        <Sec t="Campanhas" n={campaigns.length}>{campaigns.map((k) => <li key={k.id + k.acc}><Link className="link" href={`/contas/${k.acc}`}>{k.name}</Link></li>)}</Sec>
        <Sec t="Tarefas" n={tasks.length}>{tasks.map((t) => <li key={t.id}><Link className="link" href={`/tarefas?t=${t.id}`}>{t.name}</Link> {t.closed && <Badge>concluída</Badge>}</li>)}</Sec>
        <Sec t="Diagnósticos" n={findings.length}>{findings.map((f) => <li key={f.id} className="flex gap-2"><SeverityBadge s={f.severity} /><Link className="link" href={`/auditoria?f=${f.id}&tab=${f.status === "open" ? "abertos" : "resolvidos"}`}>{f.title}</Link></li>)}</Sec>
      </div>
    </>
  );
}
