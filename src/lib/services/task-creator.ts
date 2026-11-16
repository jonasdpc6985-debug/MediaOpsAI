/** Criação de tarefas no ClickUp a partir de diagnósticos, com prazo calculado e controle de duplicidade. */
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as cu from "@/lib/integrations/clickup";
import { getCreds, getIntegration } from "@/lib/integrations/store";
import { computeDueDate, zonedToUtc } from "@/lib/domain/dates";
import { adAccountUrl, taskDescription, taskTitle } from "@/lib/domain/task-builder";
import type { FindingDraft } from "@/lib/domain/audit";
import { getSettings, logActivity } from "./core";

const COMPLEXITY: Record<string, FindingDraft["complexity"]> = {
  no_delivery: "simple", disapproved_ads: "simple", payment_issue: "simple", spend_spike: "simple", budget_pacing_over: "simple",
  budget_pacing_under: "simple", scale_opportunity: "simple", low_volume: "simple",
  cost_above_goal: "moderate", cost_rising: "moderate", spend_no_result: "moderate", conversion_drop: "moderate",
  high_frequency: "moderate", ctr_drop: "moderate", low_lead_quality: "moderate",
};

const VERB: Record<string, string> = {
  no_delivery: "verificar campanha sem entrega", disapproved_ads: "corrigir anúncios reprovados", payment_issue: "regularizar pagamento da conta",
  cost_above_goal: "revisar custo por resultado", cost_rising: "investigar aumento de custo por resultado", spend_no_result: "verificar investimento sem conversões",
  conversion_drop: "investigar queda de conversões", high_frequency: "renovar criativos (frequência alta)", ctr_drop: "analisar desempenho dos criativos",
  spend_spike: "verificar aumento anormal de gasto", budget_pacing_over: "ajustar ritmo do orçamento", budget_pacing_under: "revisar subinvestimento",
  roas_below_goal: "revisar ROAS abaixo da meta", low_lead_quality: "revisar qualidade dos leads", scale_opportunity: "avaliar escala de campanha", low_volume: "avaliar estrutura com baixo volume",
};

export type CreateTaskResult = { action: "created" | "updated" | "skipped"; taskId?: string; url?: string; dueDate?: string; reason?: string };

export async function createTaskForFinding(userId: string, findingId: string, opts: { dueDate?: string; actor?: "system" | "user" } = {}): Promise<CreateTaskResult> {
  const db = await getDb();
  const [f] = await db.select().from(schema.findings).where(and(eq(schema.findings.id, findingId), eq(schema.findings.userId, userId)));
  if (!f) throw new Error("Diagnóstico não encontrado");
  if (f.status !== "open") return { action: "skipped", reason: "O problema não está mais ocorrendo." };
  if (f.isDemo) return { action: "skipped", reason: "Diagnóstico de demonstração — não cria tarefa real." };
  const creds = await getCreds(userId, "clickup");
  const integ = await getIntegration(userId, "clickup");
  const cuUserId = (integ?.meta as any)?.cuUserId as number | undefined;
  if (!creds || !cuUserId) throw new Error("Conecte o ClickUp em Integrações para criar tarefas.");
  const [client] = await db.select().from(schema.clients).where(eq(schema.clients.id, f.clientId));
  const [acc] = await db.select().from(schema.adAccounts).where(eq(schema.adAccounts.id, f.adAccountId));
  const st = await getSettings(userId);
  const title = taskTitle(client.name, VERB[f.type] ?? f.title);

  // 1) Duplicidade: tarefa já vinculada a este diagnóstico, ou tarefa aberta com mesmo título.
  const candidates: string[] = [];
  if (f.clickupTaskId) candidates.push(f.clickupTaskId);
  const sameTitle = await db.select().from(schema.clickupTasks).where(and(eq(schema.clickupTasks.userId, userId), eq(schema.clickupTasks.name, title), eq(schema.clickupTasks.closed, false)));
  candidates.push(...sameTitle.map((t) => t.id));
  for (const id of candidates) {
    const t = await cu.getTask(creds.token, id).catch(() => null);
    if (t && !cu.isClosed(t)) {
      const m = f.evidence.metrics.map((x) => `${x.label}: ${x.current}${x.baseline ? ` (ref. ${x.baseline})` : ""}`).join(" | ");
      await cu.addComment(creds.token, id, `Atualização automática MediaOps (${new Date().toLocaleString("pt-BR", { timeZone: st.timezone })}): o problema continua. ${f.what} ${m}`);
      await db.update(schema.findings).set({ clickupTaskId: id }).where(eq(schema.findings.id, f.id));
      await logActivity({ userId, actor: opts.actor ?? "system", action: "clickup.task_updated", clientId: client.id, entity: id, details: { findingId: f.id } });
      return { action: "updated", taskId: id, url: t.url };
    }
  }

  // 2) Criação
  const listId = client.clickupListId || st.clickupDefaultListId;
  if (!listId) throw new Error(`Defina a lista do ClickUp do cliente ${client.name} ou uma lista padrão em Configurações.`);
  const due = opts.dueDate ?? computeDueDate({ createdAt: new Date(), tz: st.timezone, complexity: COMPLEXITY[f.type] ?? "moderate",
    holidays: st.holidays, dueDays: st.dueDays, urgent: f.severity === "critical", workdays: st.routineDays });
  const md = taskDescription({ type: f.type, title: f.title, what: f.what, action: f.action, evidence: f.evidence, risk: f.risk, confidence: f.confidence as any }, {
    clientName: client.name, accountName: acc.name, platform: acc.platform,
    links: { adAccountUrl: adAccountUrl(acc.platform, acc.externalId), website: client.website, landingPages: client.landingPages, instagram: client.instagram,
      facebook: client.facebook, playbookUrl: client.playbookUrl, driveFolderUrl: client.driveFolderUrl,
      diagnosticUrl: process.env.APP_URL ? `${process.env.APP_URL}/auditoria?f=${f.id}` : null },
  });
  const priority = f.severity === "critical" ? 1 : f.severity === "high" ? 2 : 3;
  const created = await cu.createTask(creds.token, listId, { name: title, markdown: md, assigneeId: cuUserId,
    dueDateMs: zonedToUtc(due, st.workdayEnd, st.timezone).getTime(), priority: priority as 1 | 2 | 3, tags: ["mediaops"] });
  await db.update(schema.findings).set({ clickupTaskId: created.id }).where(eq(schema.findings.id, f.id));
  await db.insert(schema.clickupTasks).values({ id: created.id, userId, name: title, url: created.url, listId, clientId: client.id, clientConfirmed: true,
    matchScore: 1, createdBySystem: true, dueDate: zonedToUtc(due, st.workdayEnd, st.timezone), status: created.status?.status ?? null }).onConflictDoNothing();
  await logActivity({ userId, actor: opts.actor ?? "system", action: "clickup.task_created", clientId: client.id, entity: created.id, details: { title, due, findingId: f.id } });
  return { action: "created", taskId: created.id, url: created.url, dueDate: due };
}
