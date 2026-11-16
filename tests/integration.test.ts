/** Fluxo crítico com banco real (PGlite em memória) e APIs externas simuladas via fetch. */
import { describe, it, expect, beforeAll, vi } from "vitest";
import crypto from "node:crypto";

process.env.PGLITE_DIR = "memory://";
process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");

const posts: { url: string; body: any }[] = [];
const fetchMock = vi.fn(async (input: any, init?: any) => {
  const url = String(input); const method = init?.method ?? "GET";
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
  if (url.endsWith("/api/v2/user")) return json({ user: { id: 42, username: "jonas", email: "j@x.com" } });
  if (url.includes("/api/v2/team/T1/task")) return json({ tasks: [
    { id: "t1", name: "restaurante 4x subir campanha", url: "https://app.clickup.com/t/t1", status: { status: "to do", type: "open" }, list: { id: "L1", name: "R4X" }, date_updated: String(Date.now()) },
    { id: "t2", name: "restaurante revisar criativos", url: "https://app.clickup.com/t/t2", status: { status: "to do", type: "open" }, list: { id: "L9", name: "Geral" } },
  ], last_page: true });
  if (url.includes("/api/v2/list/L1/task") && method === "POST") { posts.push({ url, body: JSON.parse(init.body) }); return json({ id: "new1", url: "https://app.clickup.com/t/new1", status: { status: "to do", type: "open" } }); }
  if (url.includes("/api/v2/task/new1/comment") && method === "POST") { posts.push({ url, body: JSON.parse(init.body) }); return json({ id: "c1" }); }
  if (url.includes("/api/v2/task/new1")) return json({ id: "new1", name: "x", url: "https://app.clickup.com/t/new1", status: { status: "to do", type: "open" } });
  return new Response(JSON.stringify({ err: "not mocked " + url }), { status: 404 });
});
vi.stubGlobal("fetch", fetchMock);

let userId = "", clientId = "", accountId = "";

beforeAll(async () => {
  const { getDb, schema } = await import("@/db");
  const { saveIntegration } = await import("@/lib/integrations/store");
  const { getSettings } = await import("@/lib/services/core");
  const { addDays, localParts } = await import("@/lib/domain/dates");
  const db = await getDb();
  const [u] = await db.insert(schema.users).values({ email: "a@b.c", name: "Jonas", passwordHash: "x" }).returning();
  userId = u.id;
  await getSettings(userId);
  const [c] = await db.insert(schema.clients).values({ userId, name: "Restaurante 4X", aliases: ["4x"], clickupListId: "L1" }).returning();
  clientId = c.id;
  await db.insert(schema.clients).values({ userId, name: "Restaurante Sabor", aliases: [] });
  const [a] = await db.insert(schema.adAccounts).values({ clientId, platform: "meta", externalId: "123", name: "R4X Meta", goalType: "CPL", goalValue: 20, lastSyncAt: new Date() }).returning();
  accountId = a.id;
  const today = localParts(new Date(), "America/Recife").date;
  const rows = Array.from({ length: 21 }, (_, k) => ({ adAccountId: a.id, date: addDays(today, -(k + 1)), campaignId: "c1", campaignName: "Leads", spend: 100, impressions: 4000, linkClicks: 40, leads: k < 7 ? 2 : 6 }));
  await db.insert(schema.metricsDaily).values(rows);
  await saveIntegration(userId, "clickup", { token: "pk_test" }, { status: "connected", meta: { cuUserId: 42, teamId: "T1" } });
});

describe("ClickUp + auditoria + criação de tarefas", () => {
  it("lê tarefas atribuídas e identifica cliente", async () => {
    const { syncClickup } = await import("@/lib/services/clickup-sync");
    const r = await syncClickup(userId);
    expect(r).toMatchObject({ status: "ok", total: 2, newTasks: 2 });
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    const tasks = await db.select().from(schema.clickupTasks);
    const t1 = tasks.find((t) => t.id === "t1")!;
    expect(t1.clientId).toBe(clientId);
    expect(t1.actionCategory).toBe("launch_campaign");
    expect(tasks.find((t) => t.id === "t2")!.needsConfirmation).toBe(true); // "restaurante" é ambíguo
    expect(String(fetchMock.mock.calls.find((c) => String(c[0]).includes("/team/T1/task"))![0])).toContain("assignees%5B%5D=42");
  });

  it("audita, cria tarefa atribuída ao ID do usuário e não duplica", async () => {
    const { runAudit } = await import("@/lib/services/audit-run");
    const out = await runAudit(userId);
    const f = out.items.find((i) => i.draft.type === "cost_above_goal");
    expect(f).toBeTruthy();
    const { createTaskForFinding } = await import("@/lib/services/task-creator");
    const r1 = await createTaskForFinding(userId, f!.findingId);
    expect(r1.action).toBe("created");
    const created = posts.find((p) => p.url.includes("/list/L1/task"))!;
    expect(created.body.name).toBe("Restaurante 4X - Revisar custo por resultado");
    expect(created.body.assignees).toEqual([42]);
    for (const s of ["## Contexto", "## Como executar", "## Critério de conclusão", "## Links úteis"]) expect(created.body.markdown_content).toContain(s);
    const r2 = await createTaskForFinding(userId, f!.findingId);
    expect(r2.action).toBe("updated");
    expect(posts.filter((p) => p.url.includes("/list/L1/task"))).toHaveLength(1);
    expect(posts.some((p) => p.url.includes("/task/new1/comment"))).toBe(true);
  });

  it("segunda auditoria não reenvia a mesma notificação", async () => {
    const { runAudit } = await import("@/lib/services/audit-run");
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    const before = (await db.select().from(schema.notifications)).length;
    await runAudit(userId);
    expect((await db.select().from(schema.notifications)).length).toBe(before);
  });

  it("rotina diária é idempotente no mesmo dia", async () => {
    const { runDailyRoutine } = await import("@/lib/services/routine");
    const r1 = await runDailyRoutine(userId);
    expect(r1.skipped).toBe(false);
    if (!r1.skipped) expect(r1.summary.accountsChecked).toBe(1);
    const r2 = await runDailyRoutine(userId);
    expect(r2.skipped).toBe(true);
  });

  it("credenciais ficam criptografadas no banco", async () => {
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    const [i] = await db.select().from(schema.integrations);
    expect(i.credentialsEnc).not.toContain("pk_test");
    expect(i.credentialsEnc!.startsWith("v1:")).toBe(true);
  });
});
