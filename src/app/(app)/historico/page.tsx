import Link from "next/link";
import clsx from "clsx";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { Card, PageHeader, Badge, Empty, fmtDateTime } from "@/components/ui";

const LABEL: Record<string, string> = {
  "routine.daily_started": "Rotina diária iniciada", "routine.daily_done": "Rotina diária concluída", "sync.failed": "Falha na coleta",
  "findings.resolved": "Problemas resolvidos automaticamente", "clickup.task_created": "Tarefa criada no ClickUp", "clickup.task_updated": "Tarefa existente atualizada",
  "clickup.task_assigned": "Nova tarefa atribuída", "clickup.task_failed": "Falha ao criar tarefa", "task.context_built": "Contexto da tarefa preparado",
  "task.client_confirmed": "Cliente da tarefa confirmado", "approval.requested": "Aprovação solicitada", "approval.executed": "Ação aprovada e executada",
  "approval.rejected": "Ação rejeitada", "approval.failed": "Ação aprovada falhou", "integration.connected": "Integração conectada",
  "integration.disconnected": "Integração desconectada", "client.created": "Cliente cadastrado", "client.updated": "Cliente atualizado",
  "account.created": "Conta cadastrada", "account.updated": "Conta atualizada", "account.imported": "Contas importadas", "settings.updated": "Configurações alteradas",
  "assistant.answered": "Resposta do assistente gerada", "finding.dismissed": "Diagnóstico dispensado", "demo.seeded": "Demonstração carregada",
};

export default async function History({ searchParams }: { searchParams: Promise<{ actor?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const rows = await db.select({ l: schema.activityLog, c: schema.clients.name }).from(schema.activityLog).leftJoin(schema.clients, eq(schema.clients.id, schema.activityLog.clientId))
    .where(and(eq(schema.activityLog.userId, u.id), sp.actor ? eq(schema.activityLog.actor, sp.actor as any) : undefined)).orderBy(desc(schema.activityLog.createdAt)).limit(300);
  const runs = await db.select().from(schema.routineRuns).where(eq(schema.routineRuns.userId, u.id)).orderBy(desc(schema.routineRuns.startedAt)).limit(10);
  return (
    <>
      <PageHeader title="Histórico de Atividades" subtitle="Separado entre ações do sistema, ações suas e eventos externos." />
      <div className="mb-4 flex gap-2">{[["", "Tudo"], ["system", "Sistema"], ["user", "Você"], ["external", "Externo"]].map(([k, l]) => (
        <Link key={k} href={k ? `?actor=${k}` : "?"} className={clsx("rounded-lg px-3 py-1.5 text-sm", (sp.actor ?? "") === k ? "bg-brand-500 text-white" : "bg-surface-alt border border-surface-line text-ink-soft hover:text-ink")}>{l}</Link>))}</div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card data-tour="history" className="xl:col-span-2" pad={false}>
          {rows.length === 0 ? <Empty title="Sem atividades ainda" /> : (
            <table className="w-full"><thead><tr>{["Quando", "Origem", "Ação", "Cliente", "Detalhes"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{rows.map(({ l, c }) => (
                <tr key={l.id}><td className="td whitespace-nowrap text-ink-soft">{fmtDateTime(l.createdAt, st.timezone)}</td>
                  <td className="td"><Badge tone={l.actor === "user" ? "blue" : l.actor === "external" ? "violet" : "gray"}>{{ user: "Você", system: "Sistema", external: "Externo" }[l.actor]}</Badge></td>
                  <td className="td">{LABEL[l.action] ?? l.action}</td><td className="td">{c ?? "—"}</td>
                  <td className="td text-xs text-ink-mute max-w-xs truncate" title={JSON.stringify(l.details)}>{Object.keys(l.details).length ? JSON.stringify(l.details) : ""}</td></tr>))}</tbody></table>
          )}
        </Card>
        <Card title="Execuções da rotina">
          <ul className="space-y-2 text-sm">{runs.length === 0 && <li className="text-ink-soft">Nenhuma execução.</li>}
            {runs.map((r) => <li key={r.id} className="flex justify-between gap-2"><span>{r.kind === "daily" ? "Diária" : "Intradiária"} · {fmtDateTime(r.startedAt, st.timezone)}</span>
              <Badge tone={r.status === "done" ? "green" : r.status === "failed" ? "red" : "blue"}>{r.status === "done" ? "ok" : r.status === "failed" ? "falhou" : "rodando"}</Badge></li>)}</ul>
        </Card>
      </div>
    </>
  );
}
