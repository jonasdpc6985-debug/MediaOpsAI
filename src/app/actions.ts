"use server";
import { cookies, headers } from "next/headers";
import { tooMany } from "@/lib/rate-limit";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, getRaw, schema } from "@/db";
import { requireOwner, requireUser } from "@/lib/auth";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { getSettings, logActivity } from "@/lib/services/core";
import { disconnect, getCreds, getIntegration, saveIntegration } from "@/lib/integrations/store";
import * as meta from "@/lib/integrations/meta";
import * as cu from "@/lib/integrations/clickup";
import { testKey } from "@/lib/integrations/claude";
import { encryptJson } from "@/lib/crypto";
import { runDailyRoutine } from "@/lib/services/routine";
import { syncAll } from "@/lib/services/sync";
import { runAudit } from "@/lib/services/audit-run";
import { syncClickup } from "@/lib/services/clickup-sync";
import { buildTaskContext } from "@/lib/services/task-context";
import { createTaskForFinding } from "@/lib/services/task-creator";
import { decide, requestApproval } from "@/lib/services/approvals";
import { answerQuestion, type AssistantMode } from "@/lib/services/assistant";
import { seedDemo, removeDemo } from "@/lib/services/demo";

export type ActionState = { ok?: boolean; error?: string; message?: string; data?: any } | null;
const fail = (e: unknown): ActionState => ({ error: e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") : (e as Error).message });
const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === "string" && v.trim() ? v.trim() : null; };
const numOrNull = (fd: FormData, k: string) => { const v = str(fd, k); if (v == null) return null; const n = Number(v.replace(",", ".")); return Number.isFinite(n) ? n : null; };

// ---------- Autenticação ----------
export async function setupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const db = await getDb();
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.users);
    if (count > 0) return { error: "O sistema já foi configurado. Faça login." };
    const data = z.object({ name: z.string().min(2), email: z.string().email(), password: z.string().min(10, "mínimo de 10 caracteres") })
      .parse({ name: str(fd, "name"), email: str(fd, "email")?.toLowerCase(), password: fd.get("password") });
    const [u] = await db.insert(schema.users).values({ name: data.name, email: data.email, passwordHash: await bcrypt.hash(data.password, 12) }).returning();
    await getSettings(u.id);
    await logActivity({ userId: u.id, actor: "user", action: "user.created" });
    (await cookies()).set(SESSION_COOKIE, await signSession(u.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 14 * 86400, path: "/" });
  } catch (e) { return fail(e); }
  redirect("/integracoes");
}

export async function loginAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const db = await getDb();
  const email = str(fd, "email")?.toLowerCase() ?? "";
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (tooMany(`login:${ip}`, 10) || tooMany(`login:${email}`, 5)) return { error: "Muitas tentativas. Aguarde 15 minutos e tente de novo." };
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (!u || !(await bcrypt.compare(String(fd.get("password") ?? ""), u.passwordHash))) return { error: "E-mail ou senha incorretos." };
  (await cookies()).set(SESSION_COOKIE, await signSession(u.id), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 14 * 86400, path: "/" });
  redirect("/");
}

// ---------- Usuários (convites) ----------
export async function inviteUserAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const owner = await requireOwner();
    const data = z.object({ name: z.string().min(2, "nome obrigatório"), email: z.string().email("e-mail inválido"), password: z.string().min(10, "senha provisória com no mínimo 10 caracteres") })
      .parse({ name: str(fd, "name"), email: str(fd, "email")?.toLowerCase(), password: fd.get("password") });
    const db = await getDb();
    const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, data.email));
    if (exists) return { error: "Já existe um acesso com esse e-mail." };
    const [u] = await db.insert(schema.users).values({ name: data.name, email: data.email, passwordHash: await bcrypt.hash(data.password, 12) }).returning();
    await getSettings(u.id);
    await logActivity({ userId: owner.id, actor: "user", action: "user.invited", entity: u.id, details: { email: data.email } });
    revalidatePath("/configuracoes");
    return { ok: true, message: `Acesso criado para ${data.email}. Envie para a pessoa o endereço do site, o e-mail e a senha provisória.` };
  } catch (e) { return fail(e); }
}

export async function removeUserAction(fd: FormData): Promise<void> {
  const owner = await requireOwner();
  const id = str(fd, "id");
  if (!id || id === owner.id) return;
  const db = await getDb();
  const [u] = await db.delete(schema.users).where(eq(schema.users.id, id)).returning({ email: schema.users.email });
  if (u) await logActivity({ userId: owner.id, actor: "user", action: "user.removed", entity: id, details: { email: u.email } });
  revalidatePath("/configuracoes");
}

export async function changePasswordAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const u = await requireUser();
    const current = String(fd.get("current") ?? "");
    const next = z.string().min(10, "a nova senha precisa de no mínimo 10 caracteres").parse(fd.get("next"));
    if (next !== fd.get("confirm")) return { error: "A confirmação não é igual à nova senha." };
    if (!(await bcrypt.compare(current, u.passwordHash))) return { error: "Senha atual incorreta." };
    const db = await getDb();
    await db.update(schema.users).set({ passwordHash: await bcrypt.hash(next, 12) }).where(eq(schema.users.id, u.id));
    await logActivity({ userId: u.id, actor: "user", action: "user.password_changed" });
    return { ok: true, message: "Senha alterada." };
  } catch (e) { return fail(e); }
}

export async function logoutAction() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

// ---------- Clientes ----------
const clientSchema = z.object({
  name: z.string().min(2, "nome obrigatório"), aliases: z.array(z.string()), niche: z.string().nullable(), products: z.string().nullable(),
  region: z.string().nullable(), website: z.string().url("site inválido").nullable(), landingPages: z.array(z.string().url("URL de landing inválida")),
  instagram: z.string().nullable(), facebook: z.string().nullable(), driveFolderUrl: z.string().url("link do Drive inválido").nullable(),
  playbookUrl: z.string().url("link do playbook inválido").nullable(), clickupListId: z.string().nullable(), owner: z.string().nullable(), notes: z.string().nullable(),
});

function clientFromForm(fd: FormData) {
  const list = (k: string) => (str(fd, k) ?? "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  return clientSchema.parse({
    name: str(fd, "name"), aliases: list("aliases"), niche: str(fd, "niche"), products: str(fd, "products"), region: str(fd, "region"),
    website: str(fd, "website"), landingPages: list("landingPages"), instagram: str(fd, "instagram"), facebook: str(fd, "facebook"),
    driveFolderUrl: str(fd, "driveFolderUrl"), playbookUrl: str(fd, "playbookUrl"), clickupListId: str(fd, "clickupListId"), owner: str(fd, "owner"), notes: str(fd, "notes"),
  });
}

export async function saveClientAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  let id = str(fd, "id");
  try {
    const data = clientFromForm(fd);
    const db = await getDb();
    if (id) {
      await db.update(schema.clients).set(data).where(and(eq(schema.clients.id, id), eq(schema.clients.userId, u.id)));
      await logActivity({ userId: u.id, actor: "user", action: "client.updated", clientId: id });
    } else {
      const [c] = await db.insert(schema.clients).values({ ...data, userId: u.id }).returning();
      id = c.id;
      await logActivity({ userId: u.id, actor: "user", action: "client.created", clientId: id, details: { name: data.name } });
    }
  } catch (e) { return fail(e); }
  revalidatePath("/clientes");
  redirect(`/clientes/${id}`);
}

export async function deleteClientAction(fd: FormData) {
  const u = await requireUser();
  const id = String(fd.get("id"));
  const db = await getDb();
  await db.delete(schema.clients).where(and(eq(schema.clients.id, id), eq(schema.clients.userId, u.id)));
  await logActivity({ userId: u.id, actor: "user", action: "client.deleted", details: { id } });
  redirect("/clientes");
}

// ---------- Contas de anúncios ----------
export async function saveAccountAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const data = z.object({
      clientId: z.string().uuid("selecione o cliente"), platform: z.enum(["meta", "google"]), externalId: z.string().min(3, "ID da conta obrigatório"),
      name: z.string().min(2), objective: z.enum(["leads", "sales", "traffic", "awareness"]), monthlyBudget: z.number().nullable(),
      goalType: z.enum(["CPA", "CPL", "ROAS"]).nullable(), goalValue: z.number().nullable(), region: z.string().nullable(), product: z.string().nullable(), owner: z.string().nullable(),
    }).parse({
      clientId: str(fd, "clientId"), platform: str(fd, "platform"), externalId: (str(fd, "externalId") ?? "").replace(/^act_/, "").replace(/-/g, ""),
      name: str(fd, "name"), objective: str(fd, "objective") ?? "leads", monthlyBudget: numOrNull(fd, "monthlyBudget"),
      goalType: str(fd, "goalType"), goalValue: numOrNull(fd, "goalValue"), region: str(fd, "region"), product: str(fd, "product"), owner: str(fd, "owner"),
    });
    const db = await getDb();
    const [cl] = await db.select().from(schema.clients).where(and(eq(schema.clients.id, data.clientId), eq(schema.clients.userId, u.id)));
    if (!cl) throw new Error("Cliente inválido");
    const id = str(fd, "id");
    if (id) await db.update(schema.adAccounts).set(data).where(eq(schema.adAccounts.id, id));
    else await db.insert(schema.adAccounts).values(data).onConflictDoUpdate({ target: [schema.adAccounts.platform, schema.adAccounts.externalId], set: data });
    await logActivity({ userId: u.id, actor: "user", action: id ? "account.updated" : "account.created", clientId: data.clientId, details: { name: data.name } });
    revalidatePath("/contas");
    return { ok: true, message: "Conta salva." };
  } catch (e) { return fail(e); }
}

export async function deleteAccountAction(fd: FormData) {
  const u = await requireUser();
  const db = await getDb();
  const id = String(fd.get("id"));
  const [row] = await db.select({ a: schema.adAccounts, c: schema.clients }).from(schema.adAccounts).innerJoin(schema.clients, eq(schema.clients.id, schema.adAccounts.clientId)).where(eq(schema.adAccounts.id, id));
  if (row && row.c.userId === u.id) {
    await db.delete(schema.adAccounts).where(eq(schema.adAccounts.id, id));
    await logActivity({ userId: u.id, actor: "user", action: "account.deleted", clientId: row.c.id, details: { name: row.a.name } });
  }
  redirect("/contas");
}

export async function syncAccountsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const st = await getSettings(u.id);
    const only = str(fd, "accountId");
    const res = await syncAll(u.id, st.timezone, 4, only ? [only] : undefined);
    await runAudit(u.id, { accountIds: only ? [only] : undefined });
    revalidatePath("/", "layout");
    const failed = res.filter((r) => !r.ok);
    return failed.length ? { error: `${failed.length} conta(s) com falha: ${failed.map((f) => `${f.name}: ${f.error}`).join(" | ")}` } : { ok: true, message: `${res.length} conta(s) atualizada(s) e auditada(s).` };
  } catch (e) { return fail(e); }
}

export async function importMetaAccountsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const c = await getCreds(u.id, "meta");
    if (!c) throw new Error("Conecte a Meta primeiro.");
    const clientId = str(fd, "clientId");
    const ids = fd.getAll("accountIds").map(String);
    if (!clientId || !ids.length) throw new Error("Selecione o cliente e ao menos uma conta.");
    const all = await meta.listAdAccounts(c.accessToken);
    const db = await getDb();
    for (const a of all.filter((x) => ids.includes(x.account_id))) {
      await db.insert(schema.adAccounts).values({ clientId, platform: "meta", externalId: a.account_id, name: a.name, currency: a.currency }).onConflictDoNothing();
    }
    await logActivity({ userId: u.id, actor: "user", action: "account.imported", clientId, details: { count: ids.length } });
    revalidatePath("/contas");
    return { ok: true, message: `${ids.length} conta(s) importada(s). Configure meta e orçamento de cada uma.` };
  } catch (e) { return fail(e); }
}

// ---------- Integrações ----------
export async function connectMetaAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  const token = str(fd, "token");
  if (!token) return { error: "Informe o token de acesso." };
  try {
    const m = await meta.me(token);
    const accs = await meta.listAdAccounts(token);
    await saveIntegration(u.id, "meta", { accessToken: token }, { status: "connected", meta: { name: m.name, accounts: accs.length } });
    await logActivity({ userId: u.id, actor: "user", action: "integration.connected", details: { provider: "meta" } });
    revalidatePath("/integracoes");
    return { ok: true, message: `Conectado como ${m.name}. ${accs.length} conta(s) de anúncio acessíveis.` };
  } catch (e) { return fail(e); }
}

export async function connectClickupAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  const token = str(fd, "token");
  if (!token) return { error: "Informe o token pessoal do ClickUp (começa com pk_)." };
  try {
    const me = await cu.me(token);
    const ts = await cu.teams(token);
    const teamId = str(fd, "teamId") ?? (ts.length === 1 ? ts[0].id : null);
    const meta: Record<string, unknown> = { cuUserId: me.id, username: me.username, email: me.email, teams: ts, teamId };
    // Webhook (opcional): só funciona com APP_URL público (https).
    if (teamId && process.env.APP_URL?.startsWith("https://")) {
      try {
        const wh = await cu.createWebhook(token, teamId, `${process.env.APP_URL}/api/webhooks/clickup`);
        meta.webhookId = wh.id; meta.webhookSecretEnc = encryptJson(wh.webhook.secret);
      } catch (e) { meta.webhookError = (e as Error).message; }
    }
    await saveIntegration(u.id, "clickup", { token }, { status: "connected", meta });
    await logActivity({ userId: u.id, actor: "user", action: "integration.connected", details: { provider: "clickup" } });
    revalidatePath("/integracoes");
    return { ok: true, message: `Conectado como ${me.username} (ID ${me.id}).${teamId ? "" : " Selecione o workspace."}` };
  } catch (e) { return fail(e); }
}

export async function connectAnthropicAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  const key = str(fd, "apiKey");
  if (!key) return { error: "Informe a chave da Claude API." };
  try {
    await testKey(key);
    await saveIntegration(u.id, "anthropic", { apiKey: key }, { status: "connected" });
    revalidatePath("/integracoes");
    return { ok: true, message: "Claude API conectada." };
  } catch (e) { return fail(e); }
}

export async function testIntegrationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  const p = str(fd, "provider") as "meta" | "clickup" | "google" | "anthropic";
  try {
    if (p === "meta") { const c = await getCreds(u.id, "meta"); if (!c) throw new Error("Não conectado"); const m = await meta.me(c.accessToken); await saveIntegration(u.id, "meta", null, { status: "connected" }); revalidatePath("/integracoes"); return { ok: true, message: `OK — ${m.name}` }; }
    if (p === "clickup") { const c = await getCreds(u.id, "clickup"); if (!c) throw new Error("Não conectado"); const m = await cu.me(c.token); await saveIntegration(u.id, "clickup", null, { status: "connected" }); revalidatePath("/integracoes"); return { ok: true, message: `OK — ${m.username}` }; }
    if (p === "google") { const c = await getCreds(u.id, "google"); if (!c) throw new Error("Não conectado"); const g = await import("@/lib/integrations/google"); await g.accessToken(c.refreshToken); const cs = await g.listAccessibleCustomers(c.refreshToken).catch((e) => { throw new Error(`Token OK, mas Google Ads falhou: ${e.message}`); }); await saveIntegration(u.id, "google", null, { status: "connected", meta: { accessibleCustomers: cs } }); revalidatePath("/integracoes"); return { ok: true, message: `OK — ${cs.length} conta(s) Google Ads acessíveis` }; }
    if (p === "anthropic") { const c = await getCreds(u.id, "anthropic"); const k = c?.apiKey ?? process.env.ANTHROPIC_API_KEY; if (!k) throw new Error("Não conectado"); await testKey(k); return { ok: true, message: "OK" }; }
    throw new Error("Integração desconhecida");
  } catch (e) {
    if (p) await saveIntegration(u.id, p, null, { status: "error", lastError: (e as Error).message }).catch(() => {});
    revalidatePath("/integracoes");
    return fail(e);
  }
}

export async function disconnectAction(fd: FormData) {
  const u = await requireUser();
  const p = String(fd.get("provider")) as "meta" | "clickup" | "google" | "anthropic";
  if (p === "clickup") {
    const i = await getIntegration(u.id, "clickup"); const c = await getCreds(u.id, "clickup");
    const wh = (i?.meta as any)?.webhookId; if (c && wh) await cu.deleteWebhook(c.token, wh).catch(() => {});
  }
  await disconnect(u.id, p);
  await logActivity({ userId: u.id, actor: "user", action: "integration.disconnected", details: { provider: p } });
  revalidatePath("/integracoes");
}

export async function setClickupTeamAction(fd: FormData) {
  const u = await requireUser();
  await saveIntegration(u.id, "clickup", null, { status: "connected", meta: { teamId: String(fd.get("teamId")) } });
  revalidatePath("/integracoes");
}

// ---------- Rotina / auditoria / tarefas ----------
export async function runRoutineNowAction(_: ActionState): Promise<ActionState> {
  const u = await requireUser();
  try {
    const r = await runDailyRoutine(u.id, { force: true });
    revalidatePath("/", "layout");
    return r.skipped ? { error: r.reason } : { ok: true, message: "Rotina concluída. Resumo atualizado." };
  } catch (e) { return fail(e); }
}

export async function dismissFindingAction(fd: FormData) {
  const u = await requireUser();
  const db = await getDb();
  const id = String(fd.get("id"));
  await db.update(schema.findings).set({ status: "dismissed" }).where(and(eq(schema.findings.id, id), eq(schema.findings.userId, u.id)));
  await logActivity({ userId: u.id, actor: "user", action: "finding.dismissed", entity: id });
  revalidatePath("/auditoria");
}

export async function createTaskFromFindingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const r = await createTaskForFinding(u.id, String(fd.get("id")), { dueDate: str(fd, "dueDate") ?? undefined, actor: "user" });
    revalidatePath("/auditoria");
    if (r.action === "skipped") return { error: r.reason };
    return { ok: true, message: r.action === "created" ? `Tarefa criada (prazo ${r.dueDate}).` : "Já existia tarefa aberta — atualizada com novos dados.", data: { url: r.url } };
  } catch (e) { return fail(e); }
}

export async function requestScaleApprovalAction(fd: FormData) {
  const u = await requireUser();
  const db = await getDb();
  const [f] = await db.select().from(schema.findings).where(and(eq(schema.findings.id, String(fd.get("id"))), eq(schema.findings.userId, u.id)));
  if (!f) return;
  const campaignId = f.fingerprint.split(":")[2];
  const action = String(fd.get("actionType"));
  await requestApproval(u.id, { clientId: f.clientId, adAccountId: f.adAccountId, findingId: f.id, actionType: action, payload: { campaignId },
    what: action === "meta_pause_campaign" ? `Pausar campanha ${campaignId}` : `Ação em ${campaignId}`, why: f.what, impact: f.action, risks: f.risk });
  revalidatePath("/auditoria");
}

export async function decideApprovalAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const edits: Record<string, unknown> = {};
    const b = numOrNull(fd, "toDailyBudget"); if (b != null) edits.toDailyBudget = b;
    const d = fd.get("decision");
    if (d !== "approve" && d !== "reject") throw new Error("Decisão não informada.");
    const r = await decide(u.id, String(fd.get("id")), d, edits);
    revalidatePath("/auditoria");
    return r.status === "failed" ? { error: `Falhou: ${(r as any).error}` } : { ok: true, message: r.status === "rejected" ? "Rejeitado." : r.result === "demo" ? "Aprovado (demonstração — nada alterado na plataforma)." : "Executado na plataforma." };
  } catch (e) { return fail(e); }
}

export async function syncClickupAction(_: ActionState): Promise<ActionState> {
  const u = await requireUser();
  const r = await syncClickup(u.id);
  revalidatePath("/tarefas");
  return r.status === "ok" ? { ok: true, message: `${r.total} tarefa(s) abertas, ${r.newTasks} nova(s).` } : { error: r.error ?? "ClickUp não conectado." };
}

export async function confirmTaskClientAction(fd: FormData) {
  const u = await requireUser();
  const db = await getDb();
  const clientId = str(fd, "clientId");
  await db.update(schema.clickupTasks).set({ clientId, clientConfirmed: true, needsConfirmation: false })
    .where(and(eq(schema.clickupTasks.id, String(fd.get("taskId"))), eq(schema.clickupTasks.userId, u.id)));
  await logActivity({ userId: u.id, actor: "user", action: "task.client_confirmed", clientId, entity: String(fd.get("taskId")) });
  revalidatePath("/tarefas");
}

export async function buildContextAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try { await buildTaskContext(u.id, String(fd.get("taskId"))); revalidatePath("/tarefas"); return { ok: true, message: "Contexto preparado." }; }
  catch (e) { return fail(e); }
}

// ---------- Assistente ----------
export async function askAssistantAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const clientId = str(fd, "clientId"); const q = str(fd, "question");
    if (!clientId || !q) throw new Error("Selecione o cliente e escreva a dúvida.");
    const row = await answerQuestion(u.id, clientId, q, (str(fd, "mode") ?? "default") as AssistantMode, str(fd, "previous") ?? undefined);
    return { ok: true, data: row };
  } catch (e) { return fail(e); }
}

// ---------- Configurações ----------
export async function saveSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const time = z.string().regex(/^\d{2}:\d{2}$/, "use HH:MM");
    const tz = str(fd, "timezone") ?? "America/Recife";
    new Intl.DateTimeFormat("en", { timeZone: tz }); // valida fuso
    const data = {
      timezone: tz, routineTime: time.parse(str(fd, "routineTime")), workdayEnd: time.parse(str(fd, "workdayEnd")),
      routineDays: fd.getAll("routineDays").map(Number).filter((n) => n >= 0 && n <= 6),
      holidays: (str(fd, "holidays") ?? "").split(/[\s,;]+/).filter(Boolean).map((d) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "feriados no formato AAAA-MM-DD").parse(d)),
      dueDays: { simple: 0, moderate: Number(str(fd, "dueModerate") ?? 2), complex: Number(str(fd, "dueComplex") ?? 3) },
      thresholds: {
        cpaTolerancePct: numOrNull(fd, "cpaTolerancePct") ?? 20, minConversions: numOrNull(fd, "minConversions") ?? 10, frequencyMax: numOrNull(fd, "frequencyMax") ?? 3.5,
        ctrDropPct: numOrNull(fd, "ctrDropPct") ?? 30, spendSpikeMultiplier: numOrNull(fd, "spendSpikeMultiplier") ?? 1.8, budgetAlertPct: numOrNull(fd, "budgetAlertPct") ?? 90,
      },
      intradayIntervalMin: Math.max(15, numOrNull(fd, "intradayIntervalMin") ?? 60), clickupPollMin: Math.max(5, numOrNull(fd, "clickupPollMin") ?? 15),
      notifyWebhookUrl: str(fd, "notifyWebhookUrl"), clickupDefaultListId: str(fd, "clickupDefaultListId"), autoCreateTasks: fd.get("autoCreateTasks") === "on",
      updatedAt: new Date(),
    };
    if (data.dueDays.complex > 3 || data.dueDays.moderate > 3) throw new Error("Prazo máximo é de 3 dias úteis.");
    const db = await getDb();
    await getSettings(u.id);
    await db.update(schema.settings).set(data).where(eq(schema.settings.userId, u.id));
    await logActivity({ userId: u.id, actor: "user", action: "settings.updated" });
    revalidatePath("/configuracoes");
    return { ok: true, message: "Configurações salvas." };
  } catch (e) { return fail(e); }
}

export async function seedDemoAction(): Promise<void> { const u = await requireUser(); await seedDemo(u.id); revalidatePath("/", "layout"); }
export async function removeDemoAction(): Promise<void> { const u = await requireUser(); await removeDemo(u.id); revalidatePath("/", "layout"); }

export async function markNotificationsReadAction() {
  const u = await requireUser();
  const raw = await getRaw();
  await raw.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, [u.id]);
  revalidatePath("/", "layout");
}

// ---------- Rastreamento (Fase 6) ----------
const idList = (v: string | null, re: RegExp) => (v ?? "").split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter((s) => re.test(s));

export async function addTrackedPageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const { addPage, checkPage } = await import("@/lib/services/tracking");
    const kind = str(fd, "kind") === "site" ? "site" : "lp";
    const expected = {
      metaPixelIds: idList(str(fd, "metaPixelIds"), /^\d{10,20}$/),
      ga4Ids: idList(str(fd, "ga4Ids"), /^G-[A-Z0-9]{6,12}$/),
      googleAdsIds: idList(str(fd, "googleAdsIds"), /^AW-\d{6,12}$/),
      gtmIds: idList(str(fd, "gtmIds"), /^GTM-[A-Z0-9]{4,10}$/),
    };
    const page = await addPage(u.id, { clientId: str(fd, "clientId") ?? "", url: str(fd, "url") ?? "", label: str(fd, "label"), kind, expected });
    await logActivity({ userId: u.id, actor: "user", action: "tracking.page_added", clientId: page.clientId, details: { url: page.url } });
    const r = await checkPage(u.id, page.id);
    revalidatePath("/rastreamento");
    return { ok: true, message: `Página adicionada e verificada: nota ${r.score}/100, ${r.issues.length} ponto(s) de atenção.` };
  } catch (e) { return fail(e); }
}

export async function checkTrackedPageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const u = await requireUser();
  try {
    const { checkPage, runTrackingChecks } = await import("@/lib/services/tracking");
    const id = str(fd, "pageId");
    if (id) {
      const r = await checkPage(u.id, id);
      revalidatePath("/rastreamento");
      return { ok: true, message: `Verificado: nota ${r.score}/100, ${r.issues.length} ponto(s) de atenção.` };
    }
    const res = await runTrackingChecks(u.id);
    revalidatePath("/rastreamento");
    const bad = res.filter((r) => r.worst === "critical" || r.worst === "high").length;
    return { ok: true, message: `${res.length} página(s) verificada(s); ${bad} com problema urgente ou alto.` };
  } catch (e) { return fail(e); }
}

export async function importTrackedPagesAction(_: ActionState): Promise<ActionState> {
  const u = await requireUser();
  try {
    const { importFromClients } = await import("@/lib/services/tracking");
    const n = await importFromClients(u.id);
    revalidatePath("/rastreamento");
    return { ok: true, message: n ? `${n} página(s) importada(s) do cadastro de clientes. Clique em “Verificar todas”.` : "Nenhuma página nova: cadastre site/landing pages nos clientes ou adicione abaixo." };
  } catch (e) { return fail(e); }
}

export async function removeTrackedPageAction(fd: FormData) {
  const u = await requireUser();
  const db = await getDb();
  const id = str(fd, "pageId");
  if (id) await db.delete(schema.trackedPages).where(and(eq(schema.trackedPages.id, id), eq(schema.trackedPages.userId, u.id)));
  revalidatePath("/rastreamento");
}
