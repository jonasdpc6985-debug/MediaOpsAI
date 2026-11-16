import { describe, it, expect } from "vitest";
import { auditAccount, shouldNotify, type AuditRow, type AuditAccount } from "@/lib/domain/audit";
import { addDays } from "@/lib/domain/dates";
import { buildSummary, summaryToText } from "@/lib/domain/summary";
import { taskTitle, taskDescription } from "@/lib/domain/task-builder";

const today = "2026-11-16";
const acc: AuditAccount = { id: "a1", clientName: "Restaurante 4X", name: "R4X Meta", platform: "meta", objective: "leads", goalType: "CPL", goalValue: 20, monthlyBudget: 6000, currency: "BRL" };

function series(days: number, f: (i: number, date: string) => Partial<AuditRow>, campaignId = "c1"): AuditRow[] {
  return Array.from({ length: days }, (_, k) => {
    const i = days - k; const date = addDays(today, -i);
    return { date, campaignId, campaignName: "Campanha " + campaignId, spend: 100, impressions: 5000, reach: 3000, linkClicks: 60, leads: 6, purchases: 0, revenue: 0, ...f(i, date) };
  });
}

describe("auditoria", () => {
  it("conta saudável não gera problemas", () => {
    const rows = series(28, () => ({}));
    const f = auditAccount({ account: { ...acc, monthlyBudget: null }, rows, today });
    expect(f.filter((x) => ["critical", "high", "medium"].includes(x.severity))).toHaveLength(0);
  });

  it("CPL acima da meta com amostra suficiente", () => {
    const rows = series(28, (i) => (i <= 7 ? { leads: 3 } : {})); // CPL 33 nos últimos 7d
    const f = auditAccount({ account: { ...acc, monthlyBudget: null }, rows, today });
    const x = f.find((y) => y.type === "cost_above_goal");
    expect(x).toBeTruthy();
    expect(x!.severity).toBe("high");
  });

  it("não acusa CPL com amostra pequena", () => {
    const rows = series(28, (i) => (i <= 7 ? { leads: 1, spend: 40 } : { leads: 1, spend: 40 }));
    const f = auditAccount({ account: { ...acc, monthlyBudget: null }, rows, today });
    expect(f.find((y) => y.type === "cost_above_goal")).toBeFalsy();
  });

  it("campanha ativa sem impressões ontem é crítica", () => {
    const rows = series(10, (i) => (i === 1 ? { impressions: 0, spend: 0, leads: 0, linkClicks: 0 } : {}));
    const f = auditAccount({ account: acc, rows, today, snapshot: { disapprovedAds: [], activeCampaigns: [{ id: "c1", name: "Campanha c1", status: "ACTIVE" }] } });
    expect(f[0].type).toBe("no_delivery");
    expect(f[0].severity).toBe("critical");
  });

  it("gasto anormal ontem", () => {
    const rows = series(10, (i) => (i === 1 ? { spend: 400 } : {}));
    expect(auditAccount({ account: { ...acc, monthlyBudget: null }, rows, today }).some((y) => y.type === "spend_spike")).toBe(true);
  });

  it("oportunidade de escala só com consistência e amostra", () => {
    const rows = series(28, () => ({ leads: 10 })); // CPL 10, meta 20
    const f = auditAccount({ account: { ...acc, monthlyBudget: null }, rows, today, snapshot: { disapprovedAds: [], activeCampaigns: [{ id: "c1", name: "C1", status: "ACTIVE", dailyBudget: 100 }] } });
    const o = f.find((y) => y.type === "scale_opportunity");
    expect(o?.suggestedApproval?.payload).toMatchObject({ toDailyBudget: 120 });
  });

  it("ritmo de orçamento acima do planejado", () => {
    const rows = series(15, () => ({ spend: 400 })); // 6.000 até dia 15
    expect(auditAccount({ account: acc, rows, today }).some((y) => y.type === "budget_pacing_over")).toBe(true);
  });

  it("anti-spam de notificações", () => {
    const now = new Date("2026-11-16T15:00:00Z");
    expect(shouldNotify({ severity: "high", notifiedAt: null, notifiedSeverity: null }, now)).toBe(true);
    expect(shouldNotify({ severity: "high", notifiedAt: new Date("2026-11-16T11:00:00Z"), notifiedSeverity: "high" }, now)).toBe(false);
    expect(shouldNotify({ severity: "critical", notifiedAt: new Date("2026-11-16T11:00:00Z"), notifiedSeverity: "high" }, now)).toBe(true);
    expect(shouldNotify({ severity: "opportunity", notifiedAt: null, notifiedSeverity: null }, now)).toBe(false);
  });
});

describe("resumo e tarefas", () => {
  it("resumo no formato objetivo", () => {
    const s = buildSummary({ generatedAt: new Date(), localTime: "08:00", accountsChecked: 42, accountsFailed: [], newTasks: 4, clickupStatus: "ok",
      items: [{ clientName: "Cliente B", accountName: "x", severity: "critical", title: "Campanha ativa sem entrega", what: "", action: "Verificar aprovação." },
              { clientName: "Restaurante 4X", accountName: "y", severity: "high", title: "CPL acima da meta", what: "", action: "Revisar campanhas." }] });
    const t = summaryToText(s);
    expect(t).toContain("42 contas verificadas");
    expect(t).toContain("1. Cliente B");
    expect(s.dayPriority).toMatch(/^Cliente B/);
  });
  it("título padrão Cliente - Ação", () => {
    expect(taskTitle("Restaurante 4X", "revisar custo por lead")).toBe("Restaurante 4X - Revisar custo por lead");
  });
  it("descrição tem todas as seções e não inventa links", () => {
    const d = taskDescription({ type: "cost_above_goal", title: "CPL acima da meta", what: "x", action: "y", risk: "z", confidence: "alta", evidence: { metrics: [] } },
      { clientName: "R4X", accountName: "acc", platform: "meta", links: {} });
    for (const s of ["Contexto", "Problema", "Por que precisa ser feito", "Objetivo", "Como executar", "Informações de apoio", "Critério de conclusão", "Links úteis", "Anexos"]) expect(d).toContain(`## ${s}`);
    expect(d).toContain("_não cadastrado_");
  });
});

describe("textos", () => {
  it("preserva siglas ao colocar em minúscula", async () => {
    const { lcFirst } = await import("@/lib/domain/summary");
    expect(lcFirst("CPL acima da meta")).toBe("CPL acima da meta");
    expect(lcFirst("Campanha ativa")).toBe("campanha ativa");
  });
});
