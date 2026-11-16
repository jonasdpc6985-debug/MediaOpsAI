import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { ArrowRight, AlertTriangle, CheckCircle2, Clock, Plug, Sparkles } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings, latestDailyRun } from "@/lib/services/core";
import { accountOverview } from "@/lib/services/queries";
import { localParts } from "@/lib/domain/dates";
import { urgencyLabel, lcFirst } from "@/lib/domain/summary";
import { Card, PageHeader, SeverityBadge, Stat, DemoBadge, Badge, fmtMoney, fmtDateTime, StatusDot } from "@/components/ui";
import { RunRoutineButton } from "@/components/buttons";
import { seedDemoAction } from "@/app/actions";

export default async function Overview() {
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const run = await latestDailyRun(u.id);
  const rows = await accountOverview(u.id);
  const integ = await db.select().from(schema.integrations).where(eq(schema.integrations.userId, u.id));
  const [{ pending }] = await db.select({ pending: sql<number>`count(*)::int` }).from(schema.approvals).where(and(eq(schema.approvals.userId, u.id), eq(schema.approvals.status, "pending")));
  const [{ openTasks }] = await db.select({ openTasks: sql<number>`count(*)::int` }).from(schema.clickupTasks).where(and(eq(schema.clickupTasks.userId, u.id), eq(schema.clickupTasks.closed, false)));
  const today = localParts(new Date(), st.timezone).date;
  const runDate = run ? localParts(run.startedAt, st.timezone).date : null;
  const s = run?.summary;
  const isToday = runDate === today;
  const hour = localParts(new Date(), st.timezone).hour;
  const greet = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const status = (p: string) => integ.find((i) => i.provider === p)?.status ?? "disconnected";

  if (rows.length === 0) {
    return (
      <>
        <PageHeader title={`${greet}, ${u.name.split(" ")[0]}`} subtitle="Vamos colocar a central para funcionar." />
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { n: 1, t: "Conecte as integrações", d: "Meta, Google Ads/Drive, ClickUp e Claude API.", href: "/integracoes", icon: Plug },
            { n: 2, t: "Cadastre clientes e contas", d: "Nome oficial, apelidos (para o ClickUp), metas e orçamento.", href: "/clientes", icon: CheckCircle2 },
            { n: 3, t: "Rode a primeira análise", d: "Depois disso, a rotina roda sozinha às " + st.routineTime + ".", href: "/contas", icon: Clock },
          ].map((x) => (
            <Link key={x.n} href={x.href} className="card p-5 hover:border-brand-200 transition-colors">
              <x.icon className="h-5 w-5 text-brand-500" strokeWidth={1.75} />
              <p className="mt-3 text-sm font-semibold">{x.n}. {x.t}</p>
              <p className="text-sm text-ink-soft mt-1">{x.d}</p>
            </Link>
          ))}
        </div>
        <Card className="mt-6" title="Quer ver o sistema funcionando antes de conectar suas contas?">
          <p className="text-sm text-ink-soft">Carregue 4 clientes fictícios com 35 dias de métricas sintéticas. Tudo fica marcado como <DemoBadge /> e pode ser removido em Configurações.</p>
          <form action={seedDemoAction} className="mt-4"><button className="btn-secondary"><Sparkles className="h-4 w-4" />Carregar dados de demonstração</button></form>
        </Card>
      </>
    );
  }

  const issues = rows.filter((r) => r.openIssues > 0).length;
  const budgetRows = rows.filter((r) => r.account.monthlyBudget);
  return (
    <>
      <PageHeader
        title={`${greet}, ${u.name.split(" ")[0]}`}
        subtitle={run ? (
          <span className="inline-flex items-center gap-2">
            {run.status === "running" ? <><Clock className="h-4 w-4 text-brand-500" />Análise em andamento desde {fmtDateTime(run.startedAt, st.timezone)}…</>
              : run.status === "failed" ? <><AlertTriangle className="h-4 w-4 text-red-500" />Última rotina falhou ({fmtDateTime(run.startedAt, st.timezone)}): {run.error}</>
              : <><CheckCircle2 className="h-4 w-4 text-emerald-500" />Análise concluída em {fmtDateTime(run.finishedAt, st.timezone)}{!isToday && <Badge tone="amber">resumo de outro dia — ainda não atualizado hoje</Badge>}</>}
          </span>) : `A rotina automática começa às ${st.routineTime} (${st.timezone}).`}
        actions={<div data-tour="run-routine"><RunRoutineButton /></div>}
      />

      <div data-tour="stats" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-6">
        <Stat label="Contas monitoradas" value={rows.length} hint={`${rows.filter((r) => r.account.lastSyncError).length} com falha de coleta`} />
        <Stat label="Contas com atenção" value={issues} tone={issues ? "red" : "green"} hint="problemas abertos (média ou maior)" />
        <Stat label="Tarefas abertas (ClickUp)" value={status("clickup") === "connected" ? openTasks : "—"} hint={status("clickup") === "connected" ? "atribuídas a você" : "ClickUp não conectado"} />
        <Stat label="Aprovações pendentes" value={pending} tone={pending ? "blue" : undefined} hint="ações aguardando sua decisão" />
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card data-tour="summary" className="xl:col-span-3" title={s ? `Resumo das ${s.localTime}` : "Resumo do dia"} actions={s?.hasDemoData ? <DemoBadge /> : null}>
          {!s ? (
            <p className="text-sm text-ink-soft">Nenhum resumo gerado ainda. Clique em <b>Executar rotina agora</b> ou aguarde {st.routineTime}.</p>
          ) : (
            <div>
              <ul className="grid grid-cols-2 gap-2 text-sm mb-5">
                <li className="rounded-lg bg-surface-alt px-3 py-2"><b>{s.accountsChecked}</b> contas verificadas</li>
                <li className="rounded-lg bg-surface-alt px-3 py-2"><b className={s.problems ? "text-red-600" : ""}>{s.problems}</b> problemas precisam de atenção</li>
                <li className="rounded-lg bg-surface-alt px-3 py-2">{s.clickupStatus === "ok" ? <><b>{s.newTasks}</b> tarefas novas no ClickUp</> : <span className="text-ink-soft">ClickUp {s.clickupStatus === "not_connected" ? "não conectado" : "com falha"}</span>}</li>
                <li className="rounded-lg bg-surface-alt px-3 py-2"><b className="text-emerald-600">{s.opportunities}</b> oportunidades de otimização</li>
              </ul>
              {s.accountsFailed.length > 0 && <p className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">{s.accountsFailed.length} conta(s) não foram atualizadas: {s.accountsFailed.map((f) => f.name).join(", ")}. Os dados delas não são recentes.</p>}
              {s.priorities.length > 0 ? (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-mute mb-2">Prioridades</p>
                  <ol className="space-y-2.5">
                    {s.priorities.map((p, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-semibold text-brand-700">{i + 1}</span>
                        <div className="text-sm">
                          <p><b>{p.clientName}</b>: {lcFirst(p.title)}. <span className="text-ink-soft">{p.action}</span></p>
                          <div className="mt-1 flex gap-1.5"><SeverityBadge s={p.severity} /><span className="text-xs text-ink-mute">Urgência: {urgencyLabel(p.severity)}</span></div>
                        </div>
                      </li>
                    ))}
                  </ol>
                  {s.dayPriority && <p className="mt-5 rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-brand-700"><b>Prioridade do dia:</b> {s.dayPriority}</p>}
                </>
              ) : <p className="text-sm text-emerald-700">Nenhum problema relevante encontrado.</p>}
              <Link href="/auditoria" className="mt-5 inline-flex items-center gap-1 text-sm link">Ver análise detalhada <ArrowRight className="h-4 w-4" /></Link>
            </div>
          )}
        </Card>

        <div className="xl:col-span-2 space-y-6">
          <Card title="Integrações" actions={<Link href="/integracoes" className="text-xs link">Gerenciar</Link>}>
            <ul className="space-y-2 text-sm">
              {[["meta", "Meta Ads"], ["google", "Google Ads + Drive"], ["clickup", "ClickUp"], ["anthropic", "Claude API"]].map(([p, l]) => (
                <li key={p} className="flex items-center justify-between"><span className="flex items-center gap-2"><StatusDot status={status(p)} />{l}</span>
                  <span className="text-xs text-ink-mute">{status(p) === "connected" ? "conectado" : status(p) === "error" ? "erro" : "não conectado"}</span></li>
              ))}
            </ul>
          </Card>
          <Card title="Rotina automática">
            <p className="text-sm text-ink-soft">Início às <b className="text-ink">{st.routineTime}</b> ({st.timezone}), dias: {st.routineDays.map((d) => ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][d]).join(", ")}.</p>
            <p className="text-sm text-ink-soft mt-1">Alertas críticos a cada {st.intradayIntervalMin} min no expediente; ClickUp a cada {st.clickupPollMin} min.</p>
            {process.env.SCHEDULER_ENABLED !== "true" && <p className="mt-3 text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Agendador interno desligado (SCHEDULER_ENABLED). Use um cron externo em /api/cron/tick.</p>}
          </Card>
        </div>
      </div>

      {budgetRows.length > 0 && (
        <Card className="mt-6" title="Controle de investimento — mês atual" pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr>{["Cliente", "Conta", "Planejado", "Realizado", "Média diária", "Projeção", "Desvio"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {budgetRows.map((r) => (
                  <tr key={r.account.id} className="hover:bg-surface-alt/50">
                    <td className="td font-medium">{r.client.name} {r.account.isDemo && <DemoBadge />}</td>
                    <td className="td text-ink-soft"><Link className="link" href={`/contas/${r.account.id}`}>{r.account.name}</Link></td>
                    <td className="td">{fmtMoney(r.account.monthlyBudget, r.account.currency ?? "BRL")}</td>
                    <td className="td">{fmtMoney(r.mtd, r.account.currency ?? "BRL")}</td>
                    <td className="td">{fmtMoney(r.daily, r.account.currency ?? "BRL")}</td>
                    <td className="td">{fmtMoney(r.projection, r.account.currency ?? "BRL")}</td>
                    <td className="td">{r.budgetDeviation == null ? "—" : <Badge tone={Math.abs(r.budgetDeviation) <= 0.1 ? "green" : r.budgetDeviation > 0 ? "red" : "amber"}>{r.budgetDeviation > 0 ? "+" : ""}{(r.budgetDeviation * 100).toFixed(0)}%</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
