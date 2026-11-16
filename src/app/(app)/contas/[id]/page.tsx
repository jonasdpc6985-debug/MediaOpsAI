import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { dailySeries, campaignTable } from "@/lib/services/queries";
import { resultOf } from "@/lib/domain/audit";
import { Card, PageHeader, Badge, DemoBadge, SeverityBadge, fmtMoney, fmtNum, fmtDateTime } from "@/components/ui";
import { SpendResultChart } from "@/components/charts";
import { AccountForm } from "@/components/account-form";
import { ConfirmSubmit } from "@/components/forms";
import { SyncAccountsButton } from "@/components/buttons";
import { deleteAccountAction } from "@/app/actions";

export default async function AccountDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const [row] = await db.select({ a: schema.adAccounts, c: schema.clients }).from(schema.adAccounts).innerJoin(schema.clients, eq(schema.clients.id, schema.adAccounts.clientId)).where(eq(schema.adAccounts.id, id));
  if (!row || row.c.userId !== u.id) notFound();
  const { a, c } = row;
  const res = resultOf({ ...a, clientName: c.name, goalType: a.goalType ?? null } as any);
  const series = (await dailySeries(a.id, 30, st.timezone)).map((d) => {
    const results = res.key === "leads" ? d.leads : d.purchases;
    return { date: String(d.date), spend: d.spend, results, cost: results > 0 ? d.spend / results : null };
  });
  const camps = await campaignTable(a.id, st.timezone);
  const [snap] = await db.select().from(schema.accountSnapshots).where(eq(schema.accountSnapshots.adAccountId, a.id)).orderBy(desc(schema.accountSnapshots.capturedAt)).limit(1);
  const fnd = await db.select().from(schema.findings).where(and(eq(schema.findings.adAccountId, a.id), eq(schema.findings.status, "open")));
  const clients = await db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(eq(schema.clients.userId, u.id));
  const cur = a.currency ?? "BRL";
  return (
    <>
      <PageHeader title={c.name} subtitle={<span>{a.name} · {a.platform === "meta" ? "Meta Ads" : "Google Ads"} · ID {a.externalId} {a.isDemo && <DemoBadge />}</span>}
        actions={<SyncAccountsButton accountId={a.id} />} />
      {a.lastSyncError && <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">Última coleta falhou: {a.lastSyncError}</p>}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Últimos 30 dias">
          {series.length ? <SpendResultChart data={series} resultLabel={res.label} costLabel={res.costLabel} /> : <p className="text-sm text-ink-soft">Sem dados coletados ainda.</p>}
          <p className="mt-2 text-xs text-ink-mute">Resultados e receita conforme atribuição da própria plataforma. Última coleta: {fmtDateTime(a.lastSyncAt, st.timezone)}.</p>
        </Card>
        <Card title="Situação atual">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-ink-soft">Status da conta</dt><dd>{snap?.accountStatus ?? "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Pagamento</dt><dd>{snap?.paymentIssue ? <Badge tone="red">{snap.paymentIssue}</Badge> : snap ? "sem pendências identificadas" : "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Campanhas ativas</dt><dd>{snap?.activeCampaigns.length ?? "—"}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-soft">Anúncios reprovados</dt><dd>{snap?.disapprovedAds.length ?? "—"}</dd></div>
          </dl>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-mute">Problemas abertos</p>
          <ul className="mt-2 space-y-2">{fnd.length === 0 ? <li className="text-sm text-ink-soft">Nenhum.</li> : fnd.map((f) => <li key={f.id} className="text-sm flex gap-2"><SeverityBadge s={f.severity} /><Link className="link" href={`/auditoria?f=${f.id}`}>{f.title}</Link></li>)}</ul>
        </Card>
      </div>
      <Card className="mt-6" title="Campanhas — últimos 7 dias" pad={false}>
        <div className="overflow-x-auto"><table className="w-full">
          <thead><tr>{["Campanha", "Investimento", "Impressões", "Cliques no link", "CTR link", res.label, res.costLabel, "Receita atribuída"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>{camps.map((k) => { const r = res.key === "leads" ? k.leads : k.purchases; return (
            <tr key={k.campaignId}><td className="td font-medium">{k.name}</td><td className="td">{fmtMoney(k.spend, cur)}</td><td className="td">{fmtNum(k.impressions)}</td><td className="td">{fmtNum(k.clicks)}</td>
              <td className="td">{k.impressions ? `${((k.clicks / k.impressions) * 100).toFixed(2)}%` : "—"}</td><td className="td">{fmtNum(r)}</td><td className="td">{r ? fmtMoney(k.spend / r, cur) : "—"}</td><td className="td">{k.revenue ? fmtMoney(k.revenue, cur) : "—"}</td></tr>); })}
            {camps.length === 0 && <tr><td className="td text-ink-soft" colSpan={8}>Sem dados.</td></tr>}</tbody>
        </table></div>
      </Card>
      <Card className="mt-6" title="Configuração da conta">
        <AccountForm clients={clients} initial={{ ...a, goalType: a.goalType ?? null }} />
        <form action={deleteAccountAction} className="mt-6 border-t border-surface-line pt-4"><input type="hidden" name="id" value={a.id} /><ConfirmSubmit message="Remover esta conta e todo o histórico de métricas coletado?">Remover conta do monitoramento</ConfirmSubmit></form>
      </Card>
    </>
  );
}
