/** Sistema de aprovações: ações de impacto só executam após "Aprovar". */
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as meta from "@/lib/integrations/meta";
import { getCreds } from "@/lib/integrations/store";
import { logActivity } from "./core";

export const ACTION_LABEL: Record<string, string> = {
  meta_update_budget: "Alterar orçamento diário (Meta)",
  meta_pause_campaign: "Pausar campanha (Meta)",
  meta_activate_campaign: "Ativar campanha (Meta)",
};
const EXECUTABLE = new Set(Object.keys(ACTION_LABEL));

export async function requestApproval(userId: string, a: { clientId: string; adAccountId: string; findingId?: string; actionType: string; payload: Record<string, unknown>; what: string; why: string; impact: string; risks: string }) {
  const db = await getDb();
  if (a.findingId) {
    const [dup] = await db.select().from(schema.approvals).where(and(eq(schema.approvals.findingId, a.findingId), eq(schema.approvals.status, "pending")));
    if (dup) return dup;
  }
  const [row] = await db.insert(schema.approvals).values({ userId, ...a }).returning();
  await logActivity({ userId, actor: "system", action: "approval.requested", clientId: a.clientId, entity: row.id, details: { actionType: a.actionType } });
  return row;
}

export async function decide(userId: string, id: string, decision: "approve" | "reject", edits?: Record<string, unknown>) {
  const db = await getDb();
  const [ap] = await db.select().from(schema.approvals).where(and(eq(schema.approvals.id, id), eq(schema.approvals.userId, userId)));
  if (!ap) throw new Error("Aprovação não encontrada");
  if (ap.status !== "pending") throw new Error("Esta solicitação já foi decidida");
  if (decision === "reject") {
    await db.update(schema.approvals).set({ status: "rejected", decidedAt: new Date() }).where(eq(schema.approvals.id, id));
    await logActivity({ userId, actor: "user", action: "approval.rejected", clientId: ap.clientId, entity: id });
    return { status: "rejected" };
  }
  const payload = { ...ap.payload, ...(edits ?? {}) };
  if (!EXECUTABLE.has(ap.actionType)) throw new Error("Ação ainda não suportada para execução automática");
  const [acc] = ap.adAccountId ? await db.select().from(schema.adAccounts).where(eq(schema.adAccounts.id, ap.adAccountId)) : [];
  if (acc?.isDemo) {
    await db.update(schema.approvals).set({ status: "executed", decidedAt: new Date(), payload, result: "Simulado: conta de demonstração, nada foi alterado na plataforma." }).where(eq(schema.approvals.id, id));
    return { status: "executed", result: "demo" };
  }
  try {
    const c = await getCreds(userId, "meta");
    if (!c) throw new Error("Meta não conectada");
    const campaignId = String(payload.campaignId);
    if (ap.actionType === "meta_update_budget") await meta.updateCampaign(c.accessToken, campaignId, { dailyBudget: Number(payload.toDailyBudget) });
    if (ap.actionType === "meta_pause_campaign") await meta.updateCampaign(c.accessToken, campaignId, { status: "PAUSED" });
    if (ap.actionType === "meta_activate_campaign") await meta.updateCampaign(c.accessToken, campaignId, { status: "ACTIVE" });
    await db.update(schema.approvals).set({ status: "executed", decidedAt: new Date(), payload, result: "Executado com sucesso" }).where(eq(schema.approvals.id, id));
    await logActivity({ userId, actor: "user", action: "approval.executed", clientId: ap.clientId, entity: id, details: { actionType: ap.actionType, payload } });
    return { status: "executed" };
  } catch (e) {
    const msg = (e as Error).message;
    await db.update(schema.approvals).set({ status: "failed", decidedAt: new Date(), payload, result: msg }).where(eq(schema.approvals.id, id));
    await logActivity({ userId, actor: "user", action: "approval.failed", clientId: ap.clientId, entity: id, details: { error: msg } });
    return { status: "failed", error: msg };
  }
}
