import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { Card, PageHeader, Badge, DemoBadge, SeverityBadge, fmtMoney, fmtDateTime } from "@/components/ui";
import { ClientForm } from "@/components/client-form";
import { ConfirmSubmit } from "@/components/forms";
import { deleteClientAction } from "@/app/actions";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const [c] = await db.select().from(schema.clients).where(and(eq(schema.clients.id, id), eq(schema.clients.userId, u.id)));
  if (!c) notFound();
  const accounts = await db.select().from(schema.adAccounts).where(eq(schema.adAccounts.clientId, id));
  const findings = await db.select().from(schema.findings).where(and(eq(schema.findings.clientId, id), eq(schema.findings.status, "open")));
  const tasks = await db.select().from(schema.clickupTasks).where(eq(schema.clickupTasks.clientId, id)).orderBy(desc(schema.clickupTasks.firstSeen)).limit(20);
  const log = await db.select().from(schema.activityLog).where(eq(schema.activityLog.clientId, id)).orderBy(desc(schema.activityLog.createdAt)).limit(20);
  const L = (label: string, url?: string | null) => <li className="flex justify-between gap-3"><span className="text-ink-soft">{label}</span>{url ? <a className="link truncate max-w-[60%]" href={url.startsWith("http") ? url : `https://${url}`} target="_blank">{url}</a> : <span className="text-ink-mute">não cadastrado</span>}</li>;
  return (
    <>
      <PageHeader title={c.name} subtitle={<span>{c.niche ?? "—"} {c.region && `· ${c.region}`} {c.isDemo && <DemoBadge />}</span>} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Links e documentos">
          <ul className="space-y-2 text-sm">{L("Site", c.website)}{L("Instagram", c.instagram)}{L("Facebook", c.facebook)}{L("Pasta Drive", c.driveFolderUrl)}{L("Playbook", c.playbookUrl)}
            {c.landingPages.map((l, i) => <span key={i}>{L(`Landing ${i + 1}`, l)}</span>)}</ul>
          <p className="mt-3 text-xs text-ink-mute">Lista ClickUp: {c.clickupListId ?? "não definida (usa a lista padrão)"}</p>
        </Card>
        <Card title="Contas de anúncios">
          <ul className="space-y-2 text-sm">{accounts.length === 0 && <li className="text-ink-soft">Nenhuma. <Link className="link" href="/contas">Adicionar</Link></li>}
            {accounts.map((a) => <li key={a.id} className="flex justify-between"><Link className="link" href={`/contas/${a.id}`}>{a.name}</Link><span className="text-xs text-ink-mute">{a.platform} · {a.goalType ? `${a.goalType} ${a.goalType === "ROAS" ? a.goalValue : fmtMoney(a.goalValue)}` : "sem meta"} · {fmtMoney(a.monthlyBudget)}/mês</span></li>)}</ul>
        </Card>
        <Card title="Problemas abertos">
          <ul className="space-y-2 text-sm">{findings.length === 0 && <li className="text-ink-soft">Nenhum.</li>}{findings.map((f) => <li key={f.id} className="flex gap-2"><SeverityBadge s={f.severity} /><Link className="link" href={`/auditoria?f=${f.id}`}>{f.title}</Link></li>)}</ul>
        </Card>
        <Card title="Tarefas" className="xl:col-span-2">
          <ul className="divide-y divide-surface-line text-sm">{tasks.length === 0 && <li className="py-2 text-ink-soft">Nenhuma tarefa vinculada.</li>}
            {tasks.map((t) => <li key={t.id} className="py-2 flex justify-between gap-3"><a className="link" href={t.url ?? "#"} target="_blank">{t.name}</a><span className="text-xs text-ink-mute">{t.closed ? "concluída" : t.status ?? "aberta"}{t.createdBySystem ? " · criada pelo sistema" : ""}</span></li>)}</ul>
        </Card>
        <Card title="Histórico">
          <ul className="space-y-1.5 text-xs">{log.length === 0 && <li className="text-ink-soft">Sem registros.</li>}{log.map((l) => <li key={l.id}><span className="text-ink-mute">{fmtDateTime(l.createdAt, st.timezone)}</span> · <Badge>{l.actor}</Badge> {l.action}</li>)}</ul>
        </Card>
      </div>
      <Card className="mt-6" title="Editar cadastro"><ClientForm c={c} />
        <form action={deleteClientAction} className="mt-6 border-t border-surface-line pt-4"><input type="hidden" name="id" value={c.id} /><ConfirmSubmit message="Excluir este cliente, suas contas e diagnósticos? Esta ação não pode ser desfeita.">Excluir cliente (remove contas e histórico vinculados)</ConfirmSubmit></form>
      </Card>
    </>
  );
}
