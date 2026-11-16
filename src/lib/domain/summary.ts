import { SEVERITY_ORDER, type Severity } from "./audit";

export type SummaryItem = {
  clientName: string; accountName: string; severity: Severity; title: string; what: string; action: string;
  findingId?: string; isDemo?: boolean;
};

export type DailySummary = {
  generatedAt: string;           // ISO do término da análise
  localTime: string;             // "08:00"
  accountsChecked: number;
  accountsFailed: { name: string; error: string }[];
  problems: number;
  opportunities: number;
  newTasks: number;
  priorities: SummaryItem[];
  dayPriority: string | null;
  hasDemoData: boolean;
  clickupStatus: "ok" | "not_connected" | "error";
};

export const lcFirst = (t: string) => (t.length > 1 && t[1] === t[1].toUpperCase() && /[A-Z]/.test(t[1]) ? t : t.charAt(0).toLowerCase() + t.slice(1));

const URGENCY: Record<Severity, string> = { critical: "Urgente", high: "Alta", medium: "Média", low: "Baixa", opportunity: "Oportunidade" };
export const urgencyLabel = (s: Severity) => URGENCY[s];

export function buildSummary(input: {
  generatedAt: Date; localTime: string; accountsChecked: number; accountsFailed: { name: string; error: string }[];
  items: SummaryItem[]; newTasks: number; clickupStatus: DailySummary["clickupStatus"]; maxPriorities?: number;
}): DailySummary {
  const problems = input.items.filter((i) => ["critical", "high", "medium"].includes(i.severity));
  const opps = input.items.filter((i) => i.severity === "opportunity");
  const ordered = [...problems, ...opps].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  const priorities = ordered.slice(0, input.maxPriorities ?? 5);
  const first = priorities[0];
  return {
    generatedAt: input.generatedAt.toISOString(),
    localTime: input.localTime,
    accountsChecked: input.accountsChecked,
    accountsFailed: input.accountsFailed,
    problems: problems.length,
    opportunities: opps.length,
    newTasks: input.newTasks,
    priorities,
    dayPriority: first ? `${first.clientName}: ${lcFirst(first.action)}` : null,
    hasDemoData: input.items.some((i) => i.isDemo),
    clickupStatus: input.clickupStatus,
  };
}

export function summaryToText(s: DailySummary): string {
  const lines = [
    `Bom dia! Resumo das ${s.localTime}`,
    "",
    `• ${s.accountsChecked} contas verificadas.`,
    `• ${s.problems} problema(s) precisam de atenção.`,
    s.clickupStatus === "ok" ? `• ${s.newTasks} tarefa(s) nova(s) no ClickUp.` : `• ClickUp: ${s.clickupStatus === "not_connected" ? "não conectado" : "falha na leitura"}.`,
    `• ${s.opportunities} oportunidade(s) de otimização.`,
  ];
  if (s.accountsFailed.length) lines.push(`• ${s.accountsFailed.length} conta(s) com falha na coleta.`);
  if (s.priorities.length) {
    lines.push("", "Prioridades:");
    s.priorities.forEach((p, i) => lines.push(`${i + 1}. ${p.clientName}: ${lcFirst(p.title)}. ${p.action} [${urgencyLabel(p.severity)}]`));
  }
  if (s.dayPriority) lines.push("", `Prioridade do dia: ${s.dayPriority}`);
  if (s.hasDemoData) lines.push("", "⚠ Inclui dados de DEMONSTRAÇÃO.");
  return lines.join("\n");
}
