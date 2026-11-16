/** Cliente da ClickUp API (v2 para tarefas/webhooks, v3 para Docs). Autenticação por token pessoal (pk_...). */
import { http } from "./http";

const B2 = "https://api.clickup.com/api/v2";
const B3 = "https://api.clickup.com/api/v3";
const P = "ClickUp";
const h = (token: string) => ({ Authorization: token, "Content-Type": "application/json" });

export type CuTask = {
  id: string; name: string; description?: string; text_content?: string; markdown_description?: string;
  status?: { status: string; type?: string }; priority?: { priority: string } | null; due_date?: string | null;
  date_updated?: string; date_created?: string; url: string; list?: { id: string; name: string }; folder?: { id: string; name: string };
  assignees?: { id: number; username: string }[]; subtasks?: CuTask[]; attachments?: { title: string; url: string }[]; parent?: string | null;
};

export async function me(token: string) {
  const r = await http<{ user: { id: number; username: string; email: string } }>(P, `${B2}/user`, { headers: h(token) });
  return r.user;
}

export async function teams(token: string) {
  const r = await http<{ teams: { id: string; name: string }[] }>(P, `${B2}/team`, { headers: h(token) });
  return r.teams;
}

/** Tarefas abertas atribuídas a um usuário (por ID, nunca por nome). */
export async function tasksAssignedTo(token: string, teamId: string, userId: number, updatedAfterMs?: number): Promise<CuTask[]> {
  const out: CuTask[] = [];
  for (let page = 0; page < 20; page++) {
    const u = new URL(`${B2}/team/${teamId}/task`);
    u.searchParams.append("assignees[]", String(userId));
    u.searchParams.set("include_closed", "false");
    u.searchParams.set("subtasks", "true");
    u.searchParams.set("order_by", "updated");
    u.searchParams.set("page", String(page));
    if (updatedAfterMs) u.searchParams.set("date_updated_gt", String(updatedAfterMs));
    const r = await http<{ tasks: CuTask[]; last_page?: boolean }>(P, u.toString(), { headers: h(token) });
    out.push(...r.tasks);
    if (r.last_page !== false || r.tasks.length < 100) break;
  }
  return out;
}

export async function getTask(token: string, id: string) {
  return http<CuTask>(P, `${B2}/task/${id}?include_subtasks=true&include_markdown_description=true`, { headers: h(token) });
}

export async function getComments(token: string, id: string) {
  const r = await http<{ comments: { id: string; comment_text: string; user: { username: string }; date: string }[] }>(P, `${B2}/task/${id}/comment`, { headers: h(token) });
  return r.comments;
}

export async function listTasks(token: string, listId: string, includeClosed = true) {
  const r = await http<{ tasks: CuTask[] }>(P, `${B2}/list/${listId}/task?include_closed=${includeClosed}&subtasks=true`, { headers: h(token) });
  return r.tasks;
}

export async function getList(token: string, listId: string) {
  return http<{ id: string; name: string }>(P, `${B2}/list/${listId}`, { headers: h(token) });
}

export async function createTask(token: string, listId: string, t: { name: string; markdown: string; assigneeId: number; dueDateMs: number; priority?: 1 | 2 | 3 | 4; tags?: string[] }) {
  return http<CuTask>(P, `${B2}/list/${listId}/task`, {
    method: "POST", headers: h(token), retries: 1,
    body: JSON.stringify({ name: t.name, markdown_content: t.markdown, assignees: [t.assigneeId], due_date: t.dueDateMs, due_date_time: false, priority: t.priority, tags: t.tags }),
  });
}

export async function addComment(token: string, taskId: string, text: string) {
  return http(P, `${B2}/task/${taskId}/comment`, { method: "POST", headers: h(token), body: JSON.stringify({ comment_text: text, notify_all: false }) });
}

export async function createWebhook(token: string, teamId: string, endpoint: string) {
  return http<{ id: string; webhook: { id: string; secret: string } }>(P, `${B2}/team/${teamId}/webhook`, {
    method: "POST", headers: h(token), retries: 0,
    body: JSON.stringify({ endpoint, events: ["taskCreated", "taskUpdated", "taskAssigneeUpdated", "taskCommentPosted"] }),
  });
}

export async function deleteWebhook(token: string, webhookId: string) {
  return http(P, `${B2}/webhook/${webhookId}`, { method: "DELETE", headers: h(token), retries: 0 });
}

export async function searchDocs(token: string, workspaceId: string) {
  const r = await http<{ docs: { id: string; name: string; date_updated?: number; deleted?: boolean }[] }>(P, `${B3}/workspaces/${workspaceId}/docs?deleted=false&archived=false&limit=100`, { headers: h(token) });
  return r.docs ?? [];
}

export async function docPages(token: string, workspaceId: string, docId: string) {
  return http<{ id: string; name: string; content?: string; pages?: any[] }[]>(P, `${B3}/workspaces/${workspaceId}/docs/${docId}/pages?content_format=text/md&max_page_depth=-1`, { headers: h(token) });
}

export const isClosed = (t: CuTask) => t.status?.type === "closed" || t.status?.type === "done";
