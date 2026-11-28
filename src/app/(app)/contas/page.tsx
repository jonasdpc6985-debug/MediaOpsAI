import Link from "next/link";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { accountOverview } from "@/lib/services/queries";
import { getCreds } from "@/lib/integrations/store";
import * as meta from "@/lib/integrations/meta";
import { Card, PageHeader, Badge, DemoBadge, Empty, SeverityBadge, fmtMoney, fmtNum, timeAgo, ScoreRing, TrafficLight } from "@/components/ui";
import { AccountForm, MetaImportForm } from "@/components/account-form";
import { SyncAccountsButton } from "@/components/buttons";

export default async function Accounts() {
  const u = await requireUser();
  const db = await getDb();
  const rows = await accountOverview(u.id);
  const clients = await db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(eq(schema.clients.userId, u.id)).orderBy(schema.clients.name);
  const mc = await getCreds(u.id, "meta").catch(() => null);
  let metaAccounts: { account_id: string; name: string; already: boolean }[] = [];
  let metaErr: string | null = null;
  if (mc) {
    try { metaAccounts = (await meta.listAdAccounts(mc.accessToken)).map((a) => ({ account_id: a.account_id, name: a.name, already: rows.some((r) => r.account.platform === "meta" && r.account.externalId === a.account_id) })); }
    catch (e) { metaErr = (e as Error).message; }
  }
  return (
    <>
      <PageHeader title="Contas de Anúncios" subtitle={`${rows.length} contas monitoradas · métricas dos últimos 7 dias completos`} actions={<SyncAccountsButton />} />
      <Card data-tour="accounts" pad={false}>
        {rows.length === 0 ? <Empty title="Nenhuma conta cadastrada">Adicione abaixo ou importe da Meta após conectar a integração.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr>{["Cliente / conta", "Plataforma", "Investimento 7d", "Resultados 7d", "Custo / ROAS", "Meta", "CTR link", "Saúde", "Situação", "Coleta"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((r) => {
                  const cur = r.account.currency ?? "BRL";
                  const g = r.account.goalType;
                  const metric = g === "ROAS" ? (r.roas7 != null ? r.roas7.toFixed(2) : "—") : fmtMoney(r.cost7, cur);
                  const bad = g && r.account.goalValue && (g === "ROAS" ? (r.roas7 ?? 0) < r.account.goalValue : (r.cost7 ?? 0) > r.account.goalValue);
                  return (
                    <tr key={r.account.id} className="hover:bg-surface-alt/50">
                      <td className="td"><Link href={`/contas/${r.account.id}`} className="font-medium link">{r.client.name}</Link><div className="text-xs text-ink-mute">{r.account.name} {r.account.isDemo && <DemoBadge />}</div></td>
                      <td className="td"><Badge tone={r.account.platform === "meta" ? "blue" : "green"}>{r.account.platform === "meta" ? "Meta" : "Google"}</Badge></td>
                      <td className="td">{fmtMoney(r.spend7, cur)}</td>
                      <td className="td">{fmtNum(r.results7)} <span className="text-xs text-ink-mute">{r.resultLabel}</span></td>
                      <td className={`td ${bad ? "text-red-600 font-medium" : ""}`}>{metric} <span className="text-xs text-ink-mute">{g === "ROAS" ? "ROAS" : r.costLabel}</span></td>
                      <td className="td text-ink-soft">{g ? `${g} ${g === "ROAS" ? r.account.goalValue : fmtMoney(r.account.goalValue, cur)}` : "—"}</td>
                      <td className="td">{r.ctr7 != null ? `${(r.ctr7 * 100).toFixed(2)}%` : "—"}</td>
                      <td className="td"><span className="inline-flex items-center gap-2"><ScoreRing score={r.health.score} band={r.health.band} size={30} /><TrafficLight band={r.health.band} /></span></td>
                      <td className="td">{r.worst ? <SeverityBadge s={r.worst} /> : <Badge tone="green">OK</Badge>}{r.openIssues > 1 && <span className="ml-1 text-xs text-ink-mute">+{r.openIssues - 1}</span>}</td>
                      <td className="td text-xs">{r.account.lastSyncError ? <span className="text-red-600" title={r.account.lastSyncError}>falhou</span> : <span className="text-ink-soft">{timeAgo(r.account.lastSyncAt)}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {mc && (
        <Card className="mt-6" title="Importar contas da Meta">
          {metaErr ? <p className="text-sm text-red-600">{metaErr}</p> : clients.length === 0 ? <p className="text-sm text-ink-soft">Cadastre um cliente primeiro.</p> : <MetaImportForm clients={clients} accounts={metaAccounts} />}
        </Card>
      )}
      <Card className="mt-6" title="Adicionar conta manualmente">
        {clients.length === 0 ? <p className="text-sm text-ink-soft">Cadastre um cliente em <Link className="link" href="/clientes">Clientes e Playbooks</Link> primeiro.</p> : <AccountForm clients={clients} />}
      </Card>
    </>
  );
}
