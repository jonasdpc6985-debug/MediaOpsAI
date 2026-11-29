import Link from "next/link";
import clsx from "clsx";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { getIntegration } from "@/lib/integrations/store";
import { SEVERITY_ORDER } from "@/lib/domain/audit";
import { ACTION_LABEL } from "@/lib/services/approvals";
import { Card, PageHeader, SeverityBadge, DemoBadge, Badge, Empty, fmtDateTime, ScoreRing, TrafficLight } from "@/components/ui";
import { accountOverview } from "@/lib/services/queries";
import { CreateTaskForm, ApprovalForm } from "@/components/finding-actions";
import { SyncAccountsButton } from "@/components/buttons";
import { dismissFindingAction } from "@/app/actions";
import { ShieldCheck } from "lucide-react";

export default async function Audit({ searchParams }: { searchParams: Promise<{ tab?: string; f?: string; sev?: string; client?: string }> }) {
  const sp = await searchParams;
  const tab = sp.tab ?? "abertos";
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const cu = await getIntegration(u.id, "clickup");
  const clients = await db.select().from(schema.clients).where(eq(schema.clients.userId, u.id));
  const accounts = clients.length ? await db.select().from(schema.adAccounts).where(inArray(schema.adAccounts.clientId, clients.map((c) => c.id))) : [];
  const nameC = (id: string | null) => clients.find((c) => c.id === id)?.name ?? "—";
  const nameA = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? "—";
  const statusFilter = tab === "resolvidos" ? ["resolved", "dismissed"] : ["open"];
  let fs = tab === "aprovacoes" ? [] : await db.select().from(schema.findings).where(and(eq(schema.findings.userId, u.id), inArray(schema.findings.status, statusFilter))).orderBy(desc(schema.findings.lastSeen)).limit(300);
  if (sp.sev) fs = fs.filter((f) => f.severity === sp.sev);
  if (sp.client) fs = fs.filter((f) => f.clientId === sp.client);
  fs.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const approvals = tab === "aprovacoes" ? await db.select().from(schema.approvals).where(eq(schema.approvals.userId, u.id)).orderBy(desc(schema.approvals.createdAt)).limit(100) : [];
  const pendingCount = (await db.select({ id: schema.approvals.id }).from(schema.approvals).where(and(eq(schema.approvals.userId, u.id), eq(schema.approvals.status, "pending")))).length;
  const cuOk = cu?.status === "connected";
  const health = tab === "abertos" ? (await accountOverview(u.id)).sort((a, b) => a.health.score - b.health.score) : [];
  const q = (o: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ tab, sev: sp.sev, client: sp.client, ...o }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHeader title="Auditoria Inteligente" subtitle="Cada diagnóstico traz evidências, grau de confiança e risco. Ações de impacto passam por aprovação." actions={<SyncAccountsButton />} />
      <div data-tour="audit-tabs" className="mb-5 flex flex-wrap items-center gap-2">
        {[["abertos", "Problemas abertos"], ["aprovacoes", `Aprovações${pendingCount ? ` (${pendingCount})` : ""}`], ["resolvidos", "Resolvidos/dispensados"]].map(([k, l]) => (
          <Link key={k} href={`?tab=${k}`} className={clsx("rounded-full px-3.5 py-1.5 text-sm transition-colors", tab === k ? "bg-brand-50 text-white border border-brand-200" : "bg-surface-alt border border-surface-line text-ink-soft hover:bg-surface-hover hover:text-ink")}>{l}</Link>
        ))}
        {tab !== "aprovacoes" && (
          <div className="ml-auto flex flex-wrap gap-1.5 text-xs">
            {["", "critical", "high", "medium", "opportunity", "low"].map((s) => (
              <Link key={s} href={q({ sev: s || undefined })} className={clsx("rounded-full px-2.5 py-1", (sp.sev ?? "") === s ? "bg-brand-500 text-white" : "bg-surface-alt text-ink-soft hover:bg-surface-hover hover:text-ink")}>
                {{ "": "Todas", critical: "Urgente", high: "Alta", medium: "Média", opportunity: "Oportunidade", low: "Baixa" }[s]}
              </Link>
            ))}
          </div>
        )}
      </div>

      {health.length > 0 && (
        <div className="mb-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-mute">Pontuação das contas (0–100)</p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {health.map((r) => (
              <Link key={r.account.id} href={q({ client: sp.client === r.client.id ? undefined : r.client.id })}
                className={clsx("card flex min-w-[220px] items-center gap-3 px-4 py-3 transition-shadow hover:shadow-pop", sp.client === r.client.id && "ring-2 ring-brand-500/40")}>
                <ScoreRing score={r.health.score} band={r.health.band} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{r.client.name}</p>
                  <p className="truncate text-xs text-ink-mute">{r.account.name}</p>
                  <div className="mt-0.5"><TrafficLight band={r.health.band} label={r.health.label} /></div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {tab !== "aprovacoes" && (fs.length === 0 ? <Card><Empty icon={<ShieldCheck className="h-8 w-8" />} title={tab === "abertos" ? "Nenhum problema aberto" : "Nada aqui ainda"}>A auditoria roda na rotina diária e ao atualizar as contas.</Empty></Card> : (
        <div className="space-y-3">
          {fs.map((f, idx) => (
            <article key={f.id} id={f.id} data-tour={idx === 0 ? "finding" : undefined} className={clsx("card p-5", sp.f === f.id && "ring-2 ring-brand-200")}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2"><SeverityBadge s={f.severity} /><span className="text-sm font-semibold">{nameC(f.clientId)}</span><span className="text-xs text-ink-mute">· {nameA(f.adAccountId)}</span>{f.isDemo && <DemoBadge />}</div>
                  <h3 className="mt-2 text-[15px] font-semibold">{f.title}</h3>
                  <p className="text-sm text-ink-soft mt-0.5">{f.what}</p>
                  <p className="text-sm mt-2"><span className="font-medium">O que fazer:</span> {f.action}</p>
                </div>
                <div className="text-right text-xs text-ink-mute space-y-1">
                  <p>Confiança: <b className="text-ink">{f.confidence}</b></p>
                  <p>Detectado {fmtDateTime(f.firstSeen, st.timezone)}</p>
                  {f.status !== "open" && <Badge>{f.status === "resolved" ? "resolvido" : "dispensado"}</Badge>}
                </div>
              </div>
              <details className="mt-3 group">
                <summary className="cursor-pointer text-sm link list-none">Ver evidências e risco</summary>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <div className="rounded-lg bg-surface-alt p-3 text-sm">
                    {f.evidence.period && <p className="text-xs text-ink-mute mb-2">Período: {f.evidence.period}{f.evidence.sample ? ` · Amostra: ${f.evidence.sample}` : ""}</p>}
                    <table className="w-full text-sm"><tbody>{f.evidence.metrics.map((m, i) => (
                      <tr key={i}><td className="py-1 pr-3 text-ink-soft">{m.label}</td><td className="py-1 font-medium">{m.current}</td><td className="py-1 text-ink-mute text-xs">{m.baseline}{m.note ? ` · ${m.note}` : ""}</td></tr>))}</tbody></table>
                  </div>
                  <div className="text-sm"><p className="font-medium">Risco</p><p className="text-ink-soft">{f.risk}</p></div>
                </div>
              </details>
              {f.status === "open" && (
                <div className="mt-4 flex flex-wrap items-start justify-between gap-3 border-t border-surface-line pt-3">
                  <CreateTaskForm id={f.id} existingUrl={f.clickupTaskId} disabled={f.isDemo ? "Dados de demonstração não geram tarefa real." : !cuOk ? "Conecte o ClickUp para criar tarefas." : undefined} />
                  <form action={dismissFindingAction}><input type="hidden" name="id" value={f.id} /><button className="btn-ghost py-1.5 text-xs">Dispensar</button></form>
                </div>
              )}
            </article>
          ))}
        </div>
      ))}

      {tab === "aprovacoes" && (approvals.length === 0 ? <Card><Empty title="Nenhuma ação aguardando aprovação">Oportunidades de escala com amostra suficiente geram solicitações aqui. Nada é executado sem o seu “Aprovar”.</Empty></Card> : (
        <div className="space-y-3">
          {approvals.map((ap) => (
            <article key={ap.id} className="card p-5">
              <div className="flex flex-wrap items-center gap-2"><Badge tone={ap.status === "pending" ? "blue" : ap.status === "executed" ? "green" : ap.status === "failed" ? "red" : "gray"}>{{ pending: "Pendente", executed: "Executado", rejected: "Rejeitado", failed: "Falhou", approved: "Aprovado" }[ap.status] ?? ap.status}</Badge>
                <span className="text-sm font-semibold">{ACTION_LABEL[ap.actionType] ?? ap.actionType}</span></div>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
                <div><dt className="text-xs text-ink-mute">O que será feito</dt><dd>{ap.what}</dd></div>
                <div><dt className="text-xs text-ink-mute">Cliente · Conta</dt><dd>{nameC(ap.clientId)} · {nameA(ap.adAccountId)}</dd></div>
                <div><dt className="text-xs text-ink-mute">Justificativa</dt><dd>{ap.why}</dd></div>
                <div><dt className="text-xs text-ink-mute">Impacto esperado</dt><dd>{ap.impact}</dd></div>
                <div className="md:col-span-2"><dt className="text-xs text-ink-mute">Riscos</dt><dd>{ap.risks}</dd></div>
                {ap.result && <div className="md:col-span-2"><dt className="text-xs text-ink-mute">Resultado</dt><dd>{ap.result}</dd></div>}
              </dl>
              {ap.status === "pending" && <div className="mt-4 border-t border-surface-line pt-3"><ApprovalForm id={ap.id} budget={ap.payload.toDailyBudget as number | undefined} /></div>}
            </article>
          ))}
        </div>
      ))}
    </>
  );
}
