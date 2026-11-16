/** Leitura contextual de uma tarefa do ClickUp + localização de playbook (ClickUp e Google Drive). */
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import * as cu from "@/lib/integrations/clickup";
import * as google from "@/lib/integrations/google";
import { getCreds, getIntegration } from "@/lib/integrations/store";
import { normalize } from "@/lib/domain/matching";
import { askJson, claudeClient } from "@/lib/integrations/claude";
import { logActivity } from "./core";

export type PlaybookCandidate = { source: "clickup_task" | "clickup_doc" | "drive" | "client_link" | "attachment"; title: string; url: string; updatedAt?: string; excerpt?: string };

export type TaskContext = {
  builtAt: string;
  clientName: string | null;
  request: string;
  dueDate: string | null;
  comments: { author: string; text: string; date: string }[];
  subtasks: { name: string; status?: string }[];
  attachments: { title: string; url: string }[];
  playbooks: PlaybookCandidate[];
  playbookStatus: "found" | "conflict" | "not_found" | "no_client";
  missing: string[];
  ai?: { summary: string; deliverables: string[]; neededInfo: string[] } | null;
  errors: string[];
};

export async function buildTaskContext(userId: string, taskId: string): Promise<TaskContext> {
  const db = await getDb();
  const [row] = await db.select().from(schema.clickupTasks).where(eq(schema.clickupTasks.id, taskId));
  if (!row || row.userId !== userId) throw new Error("Tarefa não encontrada");
  const creds = await getCreds(userId, "clickup");
  if (!creds) throw new Error("ClickUp não conectado");
  const integ = await getIntegration(userId, "clickup");
  const teamId = (integ?.meta as any)?.teamId as string | undefined;
  const errors: string[] = [];

  const task = await cu.getTask(creds.token, taskId);
  const comments = await cu.getComments(creds.token, taskId).catch((e) => { errors.push(e.message); return []; });
  const client = row.clientId ? (await db.select().from(schema.clients).where(eq(schema.clients.id, row.clientId)))[0] : null;
  const playbooks: PlaybookCandidate[] = [];

  if (client) {
    const names = [client.name, ...client.aliases].map(normalize).filter((n) => n.length >= 2);
    const mentionsClient = (s: string) => { const n = normalize(s); return names.some((x) => n.includes(x)); };
    if (client.playbookUrl) playbooks.push({ source: "client_link", title: "Playbook cadastrado no cliente", url: client.playbookUrl });
    for (const a of task.attachments ?? []) if (/playbook/i.test(a.title)) playbooks.push({ source: "attachment", title: a.title, url: a.url });
    // Tarefas da lista do cliente com "playbook" no nome
    if (client.clickupListId) {
      const lt = await cu.listTasks(creds.token, client.clickupListId).catch((e) => { errors.push(e.message); return []; });
      for (const t of lt) if (/playbook/i.test(t.name)) playbooks.push({ source: "clickup_task", title: t.name, url: t.url, updatedAt: t.date_updated ? new Date(Number(t.date_updated)).toISOString() : undefined });
    }
    // Docs do ClickUp cujo nome cita o cliente e "playbook"
    if (teamId) {
      const docs = await cu.searchDocs(creds.token, teamId).catch((e) => { errors.push(`Docs ClickUp: ${e.message}`); return []; });
      for (const d of docs) if (/playbook/i.test(d.name) && mentionsClient(d.name))
        playbooks.push({ source: "clickup_doc", title: d.name, url: `https://app.clickup.com/${teamId}/v/dc/${d.id}`, updatedAt: d.date_updated ? new Date(Number(d.date_updated)).toISOString() : undefined });
    }
    // Google Drive: pasta do cliente ou busca por nome
    const g = await getCreds(userId, "google");
    if (g) {
      const folder = google.folderIdFromUrl(client.driveFolderUrl);
      const esc = (s: string) => s.replace(/'/g, "\\'");
      const q = folder ? `'${folder}' in parents and name contains 'playbook' and trashed = false`
        : `name contains 'playbook' and name contains '${esc(client.name)}' and trashed = false`;
      const files = await google.driveSearch(g.refreshToken, q).catch((e) => { errors.push(e.message); return []; });
      for (const f of files) playbooks.push({ source: "drive", title: f.name, url: f.webViewLink, updatedAt: f.modifiedTime });
    }
  }
  const uniq = playbooks.filter((p, i) => playbooks.findIndex((x) => x.url === p.url) === i)
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));

  const playbookStatus: TaskContext["playbookStatus"] = !client ? "no_client" : uniq.length === 0 ? "not_found" : uniq.filter((p) => p.source !== "client_link").length > 1 ? "conflict" : "found";
  const missing: string[] = [];
  if (!client) missing.push("Cliente não confirmado");
  if (playbookStatus === "not_found") missing.push("Playbook não localizado");
  if (!task.due_date) missing.push("Tarefa sem prazo definido");

  const desc = task.markdown_description || task.text_content || task.description || "";
  let ai: TaskContext["ai"] = null;
  const claude = await claudeClient(userId);
  if (claude) {
    try {
      ai = await askJson(claude,
        "Você é um analista de mídia paga. Leia a tarefa e responda SOMENTE com JSON {\"summary\":string,\"deliverables\":string[],\"neededInfo\":string[]}. Use apenas o que está escrito; não invente dados. Português do Brasil, frases curtas.",
        `Cliente: ${client?.name ?? "não identificado"}\nTítulo: ${task.name}\nDescrição:\n${desc.slice(0, 6000)}\n\nComentários:\n${comments.slice(0, 15).map((c) => `- ${c.user.username}: ${c.comment_text}`).join("\n").slice(0, 4000)}`, 800);
    } catch (e) { errors.push(`IA: ${(e as Error).message}`); }
  }

  const ctx: TaskContext = {
    builtAt: new Date().toISOString(), clientName: client?.name ?? null, request: desc.slice(0, 4000),
    dueDate: task.due_date ? new Date(Number(task.due_date)).toISOString() : null,
    comments: comments.slice(0, 30).map((c) => ({ author: c.user.username, text: c.comment_text, date: new Date(Number(c.date)).toISOString() })),
    subtasks: (task.subtasks ?? []).map((s) => ({ name: s.name, status: s.status?.status })),
    attachments: (task.attachments ?? []).map((a) => ({ title: a.title, url: a.url })),
    playbooks: uniq, playbookStatus, missing, ai, errors,
  };
  await db.update(schema.clickupTasks).set({ context: ctx }).where(eq(schema.clickupTasks.id, taskId));
  await logActivity({ userId, actor: "system", action: "task.context_built", clientId: client?.id, entity: taskId, details: { playbookStatus, playbooks: uniq.length } });
  return ctx;
}
