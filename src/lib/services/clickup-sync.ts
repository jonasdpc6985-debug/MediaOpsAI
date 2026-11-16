import { and, eq, notInArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as cu from "@/lib/integrations/clickup";
import { getCreds, getIntegration, markError, saveIntegration } from "@/lib/integrations/store";
import { matchClient } from "@/lib/domain/matching";
import { logActivity, notify } from "./core";

const PRIO: Record<string, string> = { "1": "urgent", "2": "high", "3": "normal", "4": "low" };

export type ClickupSyncResult = { status: "ok" | "not_connected" | "error"; total: number; newTasks: number; error?: string };

/** Lê todas as tarefas abertas atribuídas ao usuário autenticado e identifica cliente/atividade. */
export async function syncClickup(userId: string): Promise<ClickupSyncResult> {
  const creds = await getCreds(userId, "clickup");
  const integ = await getIntegration(userId, "clickup");
  if (!creds || !integ) return { status: "not_connected", total: 0, newTasks: 0 };
  const m = integ.meta as { cuUserId?: number; teamId?: string };
  if (!m.cuUserId || !m.teamId) return { status: "error", total: 0, newTasks: 0, error: "Workspace do ClickUp não selecionado" };
  const db = await getDb();
  try {
    const tasks = await cu.tasksAssignedTo(creds.token, m.teamId, m.cuUserId);
    const clients = await db.select({ id: schema.clients.id, name: schema.clients.name, aliases: schema.clients.aliases })
      .from(schema.clients).where(eq(schema.clients.userId, userId));
    const existing = new Map((await db.select().from(schema.clickupTasks).where(eq(schema.clickupTasks.userId, userId))).map((t) => [t.id, t]));
    let newTasks = 0;
    for (const t of tasks) {
      const prev = existing.get(t.id);
      const match = matchClient(t.name, clients);
      const keepClient = prev?.clientConfirmed;
      const values = {
        name: t.name, description: t.text_content ?? t.description ?? null, status: t.status?.status ?? null,
        priority: t.priority?.priority ?? null, dueDate: t.due_date ? new Date(Number(t.due_date)) : null, url: t.url,
        listId: t.list?.id ?? null, listName: t.list?.name ?? null, dateUpdated: t.date_updated ? new Date(Number(t.date_updated)) : null,
        closed: cu.isClosed(t),
        ...(keepClient ? {} : {
          clientId: match.clientId, matchScore: match.score, matchCandidates: match.candidates.map(({ clientId, name, score }) => ({ clientId, name, score })),
          needsConfirmation: match.needsConfirmation,
        }),
        actionText: match.actionText, actionCategory: match.actionCategory,
      };
      if (prev) {
        await db.update(schema.clickupTasks).set(values).where(eq(schema.clickupTasks.id, t.id));
      } else {
        newTasks++;
        await db.insert(schema.clickupTasks).values({ id: t.id, userId, ...values });
        await logActivity({ userId, actor: "external", action: "clickup.task_assigned", clientId: match.clientId, entity: t.id, details: { name: t.name } });
        const due = t.due_date ? Number(t.due_date) : null;
        const urgent = t.priority?.priority === "urgent" || PRIO[String((t.priority as any)?.id)] === "urgent" || (due && due - Date.now() < 24 * 3600e3);
        await notify(userId, {
          kind: "task", severity: urgent ? "high" : "low", title: urgent ? `Tarefa urgente: ${t.name}` : `Nova tarefa: ${t.name}`,
          body: match.needsConfirmation ? "Cliente não identificado com segurança — confirme no MediaOps." : `Cliente identificado: ${clients.find((c) => c.id === match.clientId)?.name}`,
          link: `/tarefas?t=${t.id}`, fingerprint: `task:${t.id}`,
        });
      }
    }
    // Tarefas que não vieram mais (concluídas ou desatribuídas) saem da lista aberta.
    const ids = tasks.map((t) => t.id);
    await db.update(schema.clickupTasks).set({ closed: true })
      .where(and(eq(schema.clickupTasks.userId, userId), ids.length ? notInArray(schema.clickupTasks.id, ids) : undefined));
    await saveIntegration(userId, "clickup", null, { status: "connected", meta: { lastPollAt: new Date().toISOString() } });
    return { status: "ok", total: tasks.length, newTasks };
  } catch (e) {
    const msg = (e as Error).message;
    await markError(userId, "clickup", msg);
    await notify(userId, { kind: "integration", severity: "high", title: "Falha na leitura do ClickUp", body: msg, link: "/integracoes", fingerprint: "integration:clickup" });
    return { status: "error", total: 0, newTasks: 0, error: msg };
  }
}

/** Tarefas que chegaram desde um instante (para o resumo das 08h00). */
export async function tasksSince(userId: string, since: Date) {
  const db = await getDb();
  const rows = await db.select().from(schema.clickupTasks).where(and(eq(schema.clickupTasks.userId, userId), eq(schema.clickupTasks.closed, false)));
  return rows.filter((r) => r.firstSeen >= since && !r.createdBySystem);
}
