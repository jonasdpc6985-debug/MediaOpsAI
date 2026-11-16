/** Assistente de dúvidas dos clientes: responde com base apenas nos dados disponíveis. */
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { askJson, claudeClient } from "@/lib/integrations/claude";
import { addDays, localParts } from "@/lib/domain/dates";
import { resultOf } from "@/lib/domain/audit";
import { getSettings, logActivity } from "./core";

export type AssistantMode = "default" | "shorter" | "deeper" | "formal";

function agg(rows: { spend: number; impressions: number; linkClicks: number; leads: number; purchases: number; revenue: number }[]) {
  return rows.reduce((a, r) => ({ spend: a.spend + r.spend, impressions: a.impressions + r.impressions, clicks: a.clicks + r.linkClicks, leads: a.leads + r.leads, purchases: a.purchases + r.purchases, revenue: a.revenue + r.revenue }),
    { spend: 0, impressions: 0, clicks: 0, leads: 0, purchases: 0, revenue: 0 });
}

export async function gatherClientData(userId: string, clientId: string) {
  const db = await getDb();
  const st = await getSettings(userId);
  const today = localParts(new Date(), st.timezone).date;
  const [client] = await db.select().from(schema.clients).where(and(eq(schema.clients.id, clientId), eq(schema.clients.userId, userId)));
  if (!client) throw new Error("Cliente não encontrado");
  const accounts = await db.select().from(schema.adAccounts).where(eq(schema.adAccounts.clientId, clientId));
  const ids = accounts.map((a) => a.id);
  const rows = ids.length ? await db.select().from(schema.metricsDaily).where(inArray(schema.metricsDaily.adAccountId, ids)) : [];
  const r = rows.map((x) => ({ ...x, date: String(x.date) }));
  const w = (from: number, to: number) => r.filter((x) => x.date >= addDays(today, from) && x.date <= addDays(today, to));
  const perAccount = accounts.map((a) => {
    const mine = (from: number, to: number) => w(from, to).filter((x) => x.adAccountId === a.id);
    const res = resultOf({ ...a, clientName: client.name, goalType: a.goalType ?? null } as any);
    return {
      conta: a.name, plataforma: a.platform, objetivo: a.objective, meta: a.goalType ? `${a.goalType} ${a.goalValue}` : "não cadastrada",
      resultadoPrincipal: res.label, ultimos7: agg(mine(-7, -1)), anteriores7: agg(mine(-14, -8)), ultimos30: agg(mine(-30, -1)),
      dadosDemonstrativos: a.isDemo, ultimaColeta: a.lastSyncAt?.toISOString() ?? null,
    };
  });
  const findings = await db.select().from(schema.findings).where(and(eq(schema.findings.clientId, clientId), eq(schema.findings.status, "open")));
  const history = await db.select().from(schema.activityLog).where(eq(schema.activityLog.clientId, clientId)).orderBy(desc(schema.activityLog.createdAt)).limit(30);
  return {
    client: { nome: client.name, nicho: client.niche, produtos: client.products, regiao: client.region, observacoes: client.notes },
    hoje: today, contas: perAccount,
    alertasAbertos: findings.map((f) => ({ titulo: f.title, oQue: f.what, confianca: f.confidence })),
    historicoRecente: history.map((h) => ({ quando: h.createdAt.toISOString(), acao: h.action, quem: h.actor, detalhes: h.details })),
  };
}

export async function answerQuestion(userId: string, clientId: string, question: string, mode: AssistantMode = "default", previous?: string) {
  const claude = await claudeClient(userId);
  if (!claude) throw new Error("Conecte a Claude API em Integrações (ou defina ANTHROPIC_API_KEY) para usar o assistente.");
  const data = await gatherClientData(userId, clientId);
  const style = { default: "", shorter: "Deixe a resposta ao cliente bem mais curta (2–4 frases).", deeper: "Aprofunde a explicação ao cliente, ainda em linguagem simples.", formal: "Use tom mais formal na resposta ao cliente." }[mode];
  const out = await askJson<{ clientReply: string; internalAnalysis: string; missingData: string[] }>(claude,
    `Você é um gestor de tráfego pago sênior respondendo dúvidas de clientes. Regras:
- Use SOMENTE os dados fornecidos em JSON. Nunca invente números, ações executadas ou motivos.
- Se faltar dado para responder, diga isso claramente e liste em missingData.
- Leads ≠ leads qualificados; vendas atribuídas ≠ faturamento total; respeite que cada plataforma atribui de forma diferente.
- Se houver dados marcados como demonstrativos, avise na análise interna.
- clientReply: português do Brasil, simples, profissional, sem jargão, pronto para WhatsApp/e-mail.
- internalAnalysis: técnica, com métricas, evidências e próximos passos (markdown curto).
Responda SOMENTE com JSON {"clientReply":string,"internalAnalysis":string,"missingData":string[]}. ${style}`,
    `Dúvida do cliente: """${question}"""\n${previous ? `Resposta anterior para ajustar: """${previous}"""\n` : ""}\nDados:\n${JSON.stringify(data).slice(0, 60000)}`, 2500);
  const db = await getDb();
  const [row] = await db.insert(schema.assistantAnswers).values({ userId, clientId, question, clientReply: out.clientReply,
    internalAnalysis: out.internalAnalysis + (out.missingData?.length ? `\n\n**Dados indisponíveis:** ${out.missingData.join("; ")}` : ""), dataUsed: { periodo: data.hoje, contas: data.contas.length } }).returning();
  await logActivity({ userId, actor: "system", action: "assistant.answered", clientId, entity: row.id });
  return row;
}
