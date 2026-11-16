import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { CheckCircle2, Circle, ArrowRight } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings, latestDailyRun } from "@/lib/services/core";
import { Card, PageHeader, Badge } from "@/components/ui";
import { TourButton } from "@/components/tour";

export default async function Help() {
  const u = await requireUser();
  const db = await getDb();
  const st = await getSettings(u.id);
  const integ = await db.select().from(schema.integrations).where(eq(schema.integrations.userId, u.id));
  const on = (p: string) => integ.some((i) => i.provider === p && i.status === "connected");
  const count = async (q: any) => (await q)[0].n as number;
  const realClients = await count(db.select({ n: sql<number>`count(*)::int` }).from(schema.clients).where(and(eq(schema.clients.userId, u.id), eq(schema.clients.isDemo, false))));
  const withAliases = await count(db.select({ n: sql<number>`count(*)::int` }).from(schema.clients).where(and(eq(schema.clients.userId, u.id), eq(schema.clients.isDemo, false), sql`jsonb_array_length(${schema.clients.aliases}) > 0`)));
  const demo = await count(db.select({ n: sql<number>`count(*)::int` }).from(schema.clients).where(and(eq(schema.clients.userId, u.id), eq(schema.clients.isDemo, true))));
  const accs = await db.select({ a: schema.adAccounts }).from(schema.adAccounts).innerJoin(schema.clients, eq(schema.clients.id, schema.adAccounts.clientId)).where(and(eq(schema.clients.userId, u.id), eq(schema.adAccounts.isDemo, false)));
  const run = await latestDailyRun(u.id);
  const steps = [
    { done: demo > 0 || realClients > 0, t: "Explorar com dados de demonstração", d: "Veja o sistema funcionando antes de conectar suas contas.", href: "/configuracoes", cta: "Carregar demonstração" },
    { done: on("clickup"), t: "Conectar o ClickUp", d: "Token pessoal pk_… — o sistema passa a ler as tarefas atribuídas a você.", href: "/integracoes", cta: "Conectar" },
    { done: on("meta"), t: "Conectar a Meta", d: "Token de usuário do sistema com ads_read.", href: "/integracoes", cta: "Conectar" },
    { done: on("anthropic") || !!process.env.ANTHROPIC_API_KEY, t: "Conectar a Claude API", d: "Ativa o assistente de clientes e a leitura inteligente das tarefas.", href: "/integracoes", cta: "Conectar" },
    { done: on("google"), t: "Conectar Google Ads + Drive (opcional agora)", d: "Exige credenciais no Google Cloud e developer token.", href: "/integracoes", cta: "Ver instruções" },
    { done: realClients > 0, t: "Cadastrar seus clientes", d: `${realClients} cadastrado(s).`, href: "/clientes/novo", cta: "Novo cliente" },
    { done: realClients > 0 && withAliases === realClients, t: "Preencher apelidos dos clientes", d: "Sem apelidos, tarefas como “4x subir campanha” podem não ser reconhecidas.", href: "/clientes", cta: "Revisar" },
    { done: accs.length > 0, t: "Adicionar contas de anúncios", d: `${accs.length} conta(s) real(is).`, href: "/contas", cta: "Adicionar/importar" },
    { done: accs.length > 0 && accs.every(({ a }) => a.goalType && a.monthlyBudget), t: "Definir meta e orçamento de cada conta", d: "Necessário para alertas de custo e de ritmo do orçamento.", href: "/contas", cta: "Configurar" },
    { done: !!st.clickupDefaultListId, t: "Escolher a lista padrão do ClickUp", d: "Onde as tarefas criadas pelo sistema caem quando o cliente não tem lista própria.", href: "/configuracoes", cta: "Configurar" },
    { done: accs.some(({ a }) => a.lastSyncAt), t: "Fazer a primeira coleta", d: "Botão “Atualizar todas” em Contas.", href: "/contas", cta: "Abrir contas" },
    { done: !!run && run.status === "done", t: "Rodar a rotina e ler o resumo", d: `A partir daí ela roda sozinha às ${st.routineTime}.`, href: "/", cta: "Ir para Visão Geral" },
    { done: demo === 0 && realClients > 0, t: "Remover a demonstração", d: "Quando seus dados reais estiverem entrando.", href: "/configuracoes", cta: "Configurações" },
  ];
  const done = steps.filter((s) => s.done).length;
  const faq = [
    ["O que significa o “grau de confiança”?", "Quanto de dado sustenta o diagnóstico. Alta = amostra grande; baixa = pouca conversão. Com amostra pequena o sistema não recomenda pausar nem escalar."],
    ["Por que um alerta sumiu sozinho?", "A cada coleta a auditoria roda de novo. Se o problema não ocorre mais, ele vai para “Resolvidos”."],
    ["Como o prazo das tarefas é calculado?", "Simples: mesmo dia útil. Moderada: +2 dias úteis. Complexa: +3. Se criada às 12h00 ou depois, conta a partir do próximo dia útil. Fins de semana e feriados cadastrados são pulados. Você pode definir outro prazo antes de criar."],
    ["O sistema mexe nas minhas campanhas?", "Nunca sozinho. Mudanças de orçamento ou pausa aparecem em Auditoria → Aprovações e só acontecem quando você clica em Aprovar."],
    ["O que são os dados de DEMONSTRAÇÃO?", "Clientes fictícios com métricas sintéticas, sempre com o selo roxo. Não geram tarefas reais nem alteram nada fora do sistema."],
    ["A rotina das 08h00 roda com o computador desligado?", "Não, se o MediaOps estiver rodando no seu computador. Publicado em um servidor, sim."],
  ];
  return (
    <>
      <PageHeader title="Como usar o MediaOps AI" subtitle="Siga o checklist — ele se marca sozinho conforme você configura." actions={<TourButton />} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card data-tour="checklist" className="xl:col-span-2" title={`Primeiros passos · ${done} de ${steps.length}`} actions={<Badge tone={done === steps.length ? "green" : "blue"}>{Math.round((done / steps.length) * 100)}%</Badge>}>
          <div className="mb-4 h-1.5 rounded-full bg-surface-alt"><div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
          <ol className="divide-y divide-surface-line">
            {steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3 py-3">
                {s.done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" /> : <Circle className="h-5 w-5 shrink-0 text-ink-mute/50" />}
                <div className="flex-1"><p className={`text-sm font-medium ${s.done ? "text-ink-soft line-through decoration-ink-mute/40" : ""}`}>{s.t}</p><p className="text-xs text-ink-mute mt-0.5">{s.d}</p></div>
                {!s.done && <Link href={s.href} className="inline-flex items-center gap-1 text-sm link whitespace-nowrap">{s.cta}<ArrowRight className="h-3.5 w-3.5" /></Link>}
              </li>
            ))}
          </ol>
        </Card>
        <Card title="Perguntas frequentes">
          <div className="space-y-2">{faq.map(([q, a]) => (
            <details key={q} className="rounded-lg border border-surface-line px-3 py-2"><summary className="cursor-pointer text-sm font-medium">{q}</summary><p className="mt-2 text-sm text-ink-soft">{a}</p></details>
          ))}</div>
        </Card>
      </div>
    </>
  );
}
