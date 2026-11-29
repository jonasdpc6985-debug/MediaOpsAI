import Link from "next/link";
import clsx from "clsx";
import { and, desc, eq } from "drizzle-orm";
import { ExternalLink, ListChecks } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { getIntegration } from "@/lib/integrations/store";
import { ACTION_LABEL, type ActionCategory } from "@/lib/domain/matching";
import { Card, PageHeader, Badge, Empty, fmtDateTime } from "@/components/ui";
import { SyncClickupButton } from "@/components/buttons";
import { BuildContextButton } from "@/components/task-actions";
import { confirmTaskClientAction } from "@/app/actions";

const PRIO: Record<string, ["red" | "amber" | "blue" | "gray", string]> = { urgent: ["red", "Urgente"], high: ["amber", "Alta"], normal: ["blue", "Normal"], low: ["gray", "Baixa"] };
const SRC: Record<string, string> = { clickup_task: "Tarefa ClickUp", clickup_doc: "Doc ClickUp", drive: "Google Drive", client_link: "Cadastro do cliente", attachment: "Anexo da tarefa" };

export default async function Tasks({ searchParams }: { searchParams: Promise<{ t?: string; view?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const cu = await getIntegration(u.id, "clickup");
  const clients = await db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients).where(eq(schema.clients.userId, u.id)).orderBy(schema.clients.name);
  const view = sp.view ?? "minhas";
  const tasks = await db.select().from(schema.clickupTasks).where(and(eq(schema.clickupTasks.userId, u.id), eq(schema.clickupTasks.closed, false),
    eq(schema.clickupTasks.createdBySystem, view === "sistema"))).orderBy(desc(schema.clickupTasks.firstSeen)).limit(300);
  const now = Date.now();
  // Priorização: confirmação pendente > urgência > prazo.
  const score = (t: (typeof tasks)[number]) => (t.needsConfirmation ? -1000 : 0) + ({ urgent: 0, high: 10, normal: 20, low: 30 }[t.priority ?? "normal"] ?? 20) + (t.dueDate ? Math.max(-50, (t.dueDate.getTime() - now) / 3.6e6 / 24) : 40);
  tasks.sort((a, b) => score(a) - score(b));
  const name = (id: string | null) => clients.find((c) => c.id === id)?.name;

  if (cu?.status !== "connected") return (
    <><PageHeader title="Minhas Tarefas" /><Card data-tour="tasks"><Empty icon={<ListChecks className="h-8 w-8" />} title="ClickUp não conectado">Conecte em <Link className="link" href="/integracoes">Integrações</Link> com seu token pessoal. O sistema lê apenas tarefas atribuídas ao seu ID de usuário.</Empty></Card></>
  );
  return (
    <>
      <PageHeader title="Minhas Tarefas" subtitle={`Tarefas abertas atribuídas a ${(cu.meta as any).username ?? "você"} · última leitura ${fmtDateTime((cu.meta as any).lastPollAt, st.timezone)}`} actions={<SyncClickupButton />} />
      <div data-tour="tasks" className="mb-5 flex gap-2">
        {[["minhas", "Atribuídas a mim"], ["sistema", "Criadas pelo sistema"]].map(([k, l]) => (
          <Link key={k} href={`?view=${k}`} className={clsx("rounded-lg px-3 py-1.5 text-sm", view === k ? "bg-brand-500 text-white" : "bg-surface-alt border border-surface-line text-ink-soft hover:text-ink")}>{l}</Link>))}
      </div>
      {tasks.length === 0 ? <Card><Empty title="Nenhuma tarefa aberta">Clique em “Sincronizar ClickUp” para ler agora.</Empty></Card> : (
        <div className="space-y-3">
          {tasks.map((t) => {
            const ctx = t.context;
            const overdue = t.dueDate && t.dueDate.getTime() < now;
            const [pt, pl] = PRIO[t.priority ?? ""] ?? ["gray", "Sem prioridade"];
            return (
              <article key={t.id} className={clsx("card p-5", sp.t === t.id && "ring-2 ring-brand-200")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {t.needsConfirmation ? <Badge tone="amber">Cliente a confirmar</Badge> : <Badge tone="blue">{name(t.clientId) ?? "—"}</Badge>}
                      <Badge>{ACTION_LABEL[(t.actionCategory ?? "other") as ActionCategory]}</Badge>
                      <Badge tone={pt}>{pl}</Badge>
                      {t.listName && <span className="text-xs text-ink-mute">{t.listName}</span>}
                    </div>
                    <h3 className="mt-2 text-[15px] font-semibold">{t.name}</h3>
                    {t.actionText && <p className="text-sm text-ink-soft">Atividade identificada: {t.actionText}</p>}
                  </div>
                  <div className="text-right text-xs space-y-1">
                    <p className={overdue ? "text-red-600 font-medium" : "text-ink-soft"}>Prazo: {t.dueDate ? fmtDateTime(t.dueDate, st.timezone).slice(0, 5) : "sem prazo"}{overdue ? " (vencido)" : ""}</p>
                    {t.url && <a href={t.url} target="_blank" className="inline-flex items-center gap-1 link">Abrir no ClickUp <ExternalLink className="h-3 w-3" /></a>}
                  </div>
                </div>

                {(t.needsConfirmation || !t.clientId) && (
                  <form action={confirmTaskClientAction} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 border border-amber-100 p-3">
                    <input type="hidden" name="taskId" value={t.id} />
                    <span className="text-sm text-amber-900">Qual é o cliente desta tarefa?</span>
                    <select name="clientId" defaultValue={t.matchCandidates[0]?.clientId ?? ""} className="input w-auto py-1.5" required>
                      <option value="">Selecione…</option>
                      {t.matchCandidates.map((c) => <option key={"m" + c.clientId} value={c.clientId}>{c.name} (sugestão {Math.round(c.score * 100)}%)</option>)}
                      {clients.filter((c) => !t.matchCandidates.some((m) => m.clientId === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <button className="btn-primary py-1.5">Confirmar</button>
                  </form>
                )}

                {view === "minhas" && <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-surface-line pt-3">
                  <BuildContextButton taskId={t.id} again={!!ctx} />
                  {t.actionCategory === "launch_campaign" && <span className="text-xs text-ink-mute">Plano de mídia, matriz criativa e copys automáticos chegam na Fase 4 — o contexto e o playbook já ficam preparados.</span>}
                </div>}

                {ctx && (
                  <div className="mt-4 grid gap-4 lg:grid-cols-2 text-sm">
                    <div className="space-y-3">
                      {ctx.ai ? (<div className="rounded-lg bg-brand-50/60 border border-brand-100 p-3">
                        <p className="font-medium text-brand-700">Leitura da tarefa (IA)</p><p className="mt-1">{ctx.ai.summary}</p>
                        {ctx.ai.deliverables.length > 0 && <><p className="mt-2 text-xs font-semibold text-ink-mute">ENTREGAS</p><ul className="list-disc pl-5">{ctx.ai.deliverables.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
                        {ctx.ai.neededInfo.length > 0 && <><p className="mt-2 text-xs font-semibold text-ink-mute">INFORMAÇÕES NECESSÁRIAS</p><ul className="list-disc pl-5">{ctx.ai.neededInfo.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
                      </div>) : <p className="text-xs text-ink-mute">Conecte a Claude API para gerar a leitura interpretada da tarefa.</p>}
                      {ctx.request && <details><summary className="cursor-pointer link">Descrição completa</summary><pre className="mt-2 whitespace-pre-wrap font-sans text-ink-soft">{ctx.request}</pre></details>}
                      {ctx.comments.length > 0 && <details><summary className="cursor-pointer link">{ctx.comments.length} comentário(s)</summary><ul className="mt-2 space-y-1.5">{ctx.comments.map((c, i) => <li key={i}><b>{c.author}:</b> {c.text}</li>)}</ul></details>}
                      {ctx.subtasks.length > 0 && <p className="text-ink-soft">Subtarefas: {ctx.subtasks.map((s) => s.name).join("; ")}</p>}
                      {ctx.attachments.length > 0 && <p className="text-ink-soft">Anexos: {ctx.attachments.map((a, i) => <a key={i} className="link mr-2" href={a.url} target="_blank">{a.title}</a>)}</p>}
                    </div>
                    <div className="space-y-3">
                      <div>
                        <p className="font-medium">Playbook {ctx.playbookStatus === "found" ? <Badge tone="green">localizado</Badge> : ctx.playbookStatus === "conflict" ? <Badge tone="amber">mais de uma versão — confirme qual usar</Badge> : ctx.playbookStatus === "no_client" ? <Badge tone="amber">confirme o cliente</Badge> : <Badge tone="red">não encontrado</Badge>}</p>
                        <ul className="mt-2 space-y-1">{ctx.playbooks.map((p, i) => <li key={i}><a className="link" href={p.url} target="_blank">{p.title}</a> <span className="text-xs text-ink-mute">· {SRC[p.source]}{p.updatedAt ? ` · atualizado ${fmtDateTime(p.updatedAt, st.timezone)}` : ""}</span></li>)}</ul>
                        {ctx.playbookStatus === "not_found" && <p className="text-xs text-ink-soft mt-1">Procurado em: link do cliente, anexos, lista do cliente no ClickUp, Docs do ClickUp e Google Drive. Nenhum conteúdo foi inventado.</p>}
                      </div>
                      {ctx.missing.length > 0 && <div><p className="font-medium">Pendências</p><ul className="list-disc pl-5 text-ink-soft">{ctx.missing.map((m, i) => <li key={i}>{m}</li>)}</ul></div>}
                      {ctx.errors.length > 0 && <p className="text-xs text-red-600">Avisos: {ctx.errors.join(" | ")}</p>}
                      <p className="text-xs text-ink-mute">Contexto preparado em {fmtDateTime(ctx.builtAt, st.timezone)}.</p>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
