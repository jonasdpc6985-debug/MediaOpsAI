import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { ArrowRight, AlertTriangle, CheckCircle2, Clock, Plug, Sparkles, ShieldCheck, ListChecks, CalendarClock } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings, latestDailyRun } from "@/lib/services/core";
import { accountOverview, todayAgenda } from "@/lib/services/queries";
import { localParts } from "@/lib/domain/dates";
import { urgencyLabel, lcFirst } from "@/lib/domain/summary";
import { Card, PageHeader, SeverityBadge, Stat, DemoBadge, Badge, fmtMoney, fmtNum, fmtDateTime, StatusDot, TrafficLight, ScoreRing } from "@/components/ui";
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
            <Link key={x.n} href={x.href} className="card p-5 hover:border-brand-200 hover:bg-[#131D36] transition-colors">
              <x.icon className="h-5 w-5 text-[#B79CFF]" strokeWidth={1.8} />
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

  const cur = rows[0]?.account.currency ?? "BRL";
  const leadRows = rows.filter((r) => r.resultLabel === "leads");
  const saleRows = rows.filter((r) => r.resultLabel !== "leads");
  const leadSpend = leadRows.reduce((a, r) => a + r.spend7, 0), leads = leadRows.reduce((a, r) => a + r.leads7, 0);
  const saleSpend = saleRows.reduce((a, r) => a + r.spend7, 0), revenue = saleRows.reduce((a, r) => a + r.revenue7, 0);
  const kpi = { spend: rows.reduce((a, r) => a + r.spend7, 0), leads, cpl: leads > 0 ? leadSpend / leads : null, roas: saleSpend > 0 ? revenue / saleSpend : null };
  const alertCount = rows.filter((r) => r.health.band !== "saudavel").length;

  const byClient = new Map<string, { id: string; name: string; demo: boolean; accounts: number; issues: number; score: number; band: "saudavel" | "atencao" | "critico"; label: string }>();
  const rank = { saudavel: 0, atencao: 1, critico: 2 } as const;
  for (const r of rows) {
    const c = byClient.get(r.client.id) ?? { id: r.client.id, name: r.client.name, demo: r.account.isDemo, accounts: 0, issues: 0, score: 100, band: "saudavel" as const, label: "Saudável" };
    c.accounts++; c.issues += r.openIssues;
    if (r.health.score < c.score) c.score = r.health.score;
    if (rank[r.health.band] > rank[c.band]) { c.band = r.health.band; c.label = r.health.label; }
    byClient.set(r.client.id, c);
  }
  const clientsHealth = [...byClient.values()].sort((a, b) => rank[b.band] - rank[a.band] || a.score - b.score);

  const lpNow = localParts(new Date(), st.timezone);
  const endOfToday = new Date(Date.now() + ((23 - lpNow.hour) * 60 + (59 - lpNow.minute)) * 60e3);
  const ag = await todayAgenda(u.id, endOfToday);
  const todo: { kind: "finding" | "approval" | "task"; client: string; title: string; detail: string; href: string; badge: React.ReactNode }[] = [
    ...ag.finds.map(({ f, c }) => ({ kind: "finding" as const, client: c.name, title: f.title, detail: f.action, href: `/auditoria?f=${f.id}`, badge: <SeverityBadge s={f.severity} /> })),
    ...ag.appr.map(({ a, c }) => ({ kind: "approval" as const, client: c?.name ?? "", title: "Aprovar: " + a.what, detail: "Ação aguardando sua decisão", href: "/auditoria", badge: <Badge tone="blue">aprovação</Badge> })),
    ...ag.tasks.map((t) => ({ kind: "task" as const, client: t.listName ?? "", title: t.name, detail: t.dueDate && t.dueDate < new Date() ? `Atrasada — venceu ${fmtDateTime(t.dueDate, st.timezone)}` : "Vence hoje", href: t.url ?? "/tarefas",
      badge: <Badge tone={t.dueDate && t.dueDate < new Date() ? "red" : "amber"}>{t.dueDate && t.dueDate < new Date() ? "atrasada" : "hoje"}</Badge> })),
  ];
  const budgetRows = rows.filter((r) => r.account.monthlyBudget);
  return (
    <>
      <PageHeader
        title={`${greet}, ${u.name.split(" ")[0]}`}
        subtitle={run ? (
          <span className="inline-flex items-center gap-2">
            {run.status === "running" ? <><Clock className="h-4 w-4 text-[#B79CFF]" />Análise em andamento desde {fmtDateTime(run.startedAt, st.timezone)}…</>
              : run.status === "failed" ? <><AlertTriangle className="h-4 w-4 text-red-500" />Última rotina falhou ({fmtDateTime(run.startedAt, st.timezone)}): {run.error}</>
              : <><CheckCircle2 className="h-4 w-4 text-emerald-500" />Análise concluída em {fmtDateTime(run.finishedAt, st.timezone)}{!isToday && <Badge tone="amber">resumo de outro dia — ainda não atualizado hoje</Badge>}</>}
          </span>) : `A rotina automática começa às ${st.routineTime} (${st.timezone}).`}
        actions={<div data-tour="run-routine"><RunRoutineButton /></div>}
      />

      <div data-tour="stats" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5 mb-6">
        <Stat label="Investimento (7 dias)" value={fmtMoney(kpi.spend, cur)} hint={`${rows.length} contas · ${rows.filter((r) => r.account.lastSyncError).length} com falha de coleta`} />
        <Stat label="Leads (7 dias)" value={fmtNum(kpi.leads)} hint="soma das contas de leads" />
        <Stat label="CPL médio" value={kpi.cpl == null ? "—" : fmtMoney(kpi.cpl, cur)} hint="investimento ÷ leads (contas de leads)" />
        <Stat label="ROAS" value={kpi.roas == null ? "—" : kpi.roas.toFixed(2)} hint="receita atribuída ÷ investimento (vendas)" />
        <Stat label="Contas em alerta" value={alertCount} tone={alertCount ? "red" : "green"} hint={`${rows.filter((r) => r.health.band === "critico").length} críticas · ${rows.filter((r) => r.health.band === "atencao").length} em atenção`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-5 mb-6">
        <Card className="xl:col-span-3" title={<span className="inline-flex items-center gap-2"><ListChecks className="h-[18px] w-[18px] text-[#B79CFF]" />O que fazer hoje</span>}
          actions={<span className="flex items-center gap-2"><span className="text-xs text-ink-mute">{todo.length} itens</span><span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">Priorizado pela IA</span></span>}>
          {todo.length === 0 ? <p className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">Nada urgente: sem problemas críticos/altos, aprovações ou tarefas vencendo hoje.</p> : (
            <ol className="flex flex-col gap-2.5">
              {todo.map((t, i) => (
                <li key={i} className="flex items-start gap-3 rounded-xl border border-[#1B2643] bg-surface-deep p-3.5">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-surface-alt">
                    {t.kind === "finding" ? <AlertTriangle className="h-4 w-4 text-red-600" /> : t.kind === "approval" ? <ShieldCheck className="h-4 w-4 text-[#B79CFF]" /> : <CalendarClock className="h-4 w-4 text-amber-600" />}
                  </span>
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">{t.badge}{t.client && <span className="text-xs text-ink-mute">{t.client}</span>}</div>
                    <p className="mt-1.5 leading-[1.45] text-ink">{t.title}</p>
                    <p className="text-[13px] text-ink-soft mt-0.5">{t.detail}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 self-center">
                    <Link href={t.href} className="btn-primary min-h-[32px] rounded-[9px] px-3 text-[13px]" target={t.href.startsWith("http") ? "_blank" : undefined}>Abrir</Link>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="xl:col-span-2" title="Saúde dos clientes" actions={<Link href="/auditoria" className="text-[13px] link">Abrir auditoria</Link>} pad={false}>
          <ul className="border-t border-surface-line divide-y divide-[#18223B]">
            {clientsHealth.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-[#131D36]">
                <ScoreRing score={c.score} band={c.band} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#F1F4FB]">{c.name} {c.demo && <DemoBadge />}</p>
                  <p className="text-xs text-ink-mute">{c.accounts} conta(s) · {c.issues} problema(s) aberto(s)</p>
                </div>
                <TrafficLight band={c.band} label={c.label} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card data-tour="summary" className="xl:col-span-3" title={s ? `Resumo das ${s.localTime}` : "Resumo do dia"} actions={s?.hasDemoData ? <DemoBadge /> : null}>
          {!s ? (
            <p className="text-sm text-ink-soft">Nenhum resumo gerado ainda. Clique em <b>Executar rotina agora</b> ou aguarde {st.routineTime}.</p>
          ) : (
            <div>
              <ul className="grid grid-cols-2 gap-2 text-sm mb-5">
                <li className="rounded-xl border border-[#1B2643] bg-surface-deep px-3 py-2.5"><b className="text-white">{s.accountsChecked}</b> contas verificadas</li>
                <li className="rounded-xl border border-[#1B2643] bg-surface-deep px-3 py-2.5"><b className={s.problems ? "text-red-600" : "text-white"}>{s.problems}</b> problemas precisam de atenção</li>
                <li className="rounded-xl border border-[#1B2643] bg-surface-deep px-3 py-2.5">{s.clickupStatus === "ok" ? <><b className="text-white">{s.newTasks}</b> tarefas novas no ClickUp</> : <span className="text-ink-soft">ClickUp {s.clickupStatus === "not_connected" ? "não conectado" : "com falha"}</span>}</li>
                <li className="rounded-xl border border-[#1B2643] bg-surface-deep px-3 py-2.5"><b className="text-emerald-600">{s.opportunities}</b> oportunidades de otimização</li>
              </ul>
              {s.accountsFailed.length > 0 && <p className="mb-4 text-sm text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">{s.accountsFailed.length} conta(s) não foram atualizadas: {s.accountsFailed.map((f) => f.name).join(", ")}. Os dados delas não são recentes.</p>}
              {s.priorities.length > 0 ? (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-mute mb-2">Prioridades</p>
                  <ol className="space-y-2.5">
                    {s.priorities.map((p, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">{i + 1}</span>
                        <div className="text-sm">
                          <p><b className="text-white">{p.clientName}</b>: {lcFirst(p.title)}. <span className="text-ink-soft">{p.action}</span></p>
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
                  <tr key={r.account.id} className="hover:bg-[#131D36]">
                    <td className="td font-semibold text-[#F1F4FB]">{r.client.name} {r.account.isDemo && <DemoBadge />}</td>
                    <td className="td text-ink-soft"><Link className="link" href={`/contas/${r.account.id}`}>{r.account.name}</Link></td>
                    <td className="td">{fmtMoney(r.account.monthlyBudget, r.account.currency ?? "BRL")}</td>
                    <td className="td">{fmtMoney(r.mtd, r.account.currency ?? "BRL")}</td>
                    <td className="td">{fmtMoney(r.daily, r.account.currency ?? "BRL")}</td>
                    <td className="td">{fmtMoney(r.projection, r.account.currency ?? "BRL")}</td>
                    <td className="td">{r.budgetDeviation == null ? "—" : <Badge tone={Math.abs(r.budgetDeviation) <= 0.1 ? "green" : r.budgetDeviation > 0 ? "red" : "amber"}>{Math.round(r.budgetDeviation * 100) > 0 ? "+" : ""}{Math.round(r.budgetDeviation * 100) === 0 ? 0 : Math.round(r.budgetDeviation * 100)}%</Badge>}</td>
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
