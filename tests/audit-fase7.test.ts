import { describe, it, expect } from "vitest";
import { auditAccount, accountScore, type AuditRow, type AuditAccount } from "@/lib/domain/audit";
import { competitorAlert, INTRADAY_ALERT_TYPES } from "@/lib/domain/alerts";
import { addDays } from "@/lib/domain/dates";

const today = "2026-11-16";
const acc: AuditAccount = { id: "a1", clientName: "Cliente", name: "Meta", platform: "meta", objective: "leads", goalType: "CPL", goalValue: 20, monthlyBudget: null, currency: "BRL" };

function series(days: number, f: (i: number) => Partial<AuditRow>, campaignId = "c1"): AuditRow[] {
  return Array.from({ length: days }, (_, k) => {
    const i = days - k;
    return { date: addDays(today, -i), campaignId, campaignName: "Campanha " + campaignId, spend: 100, impressions: 5000, reach: 3000, linkClicks: 60, leads: 6, purchases: 0, revenue: 0, ...f(i) };
  });
}

describe("fadiga de criativo", () => {
  it("frequência alta + CTR caindo vira fadiga (e não ctr_drop)", () => {
    const rows = series(28, (i) => (i <= 7 ? { reach: 1200, linkClicks: 35 } : {})); // freq ~4.2, CTR -42%
    const f = auditAccount({ account: acc, rows, today });
    const x = f.find((y) => y.type === "creative_fatigue");
    expect(x).toBeTruthy();
    expect(x!.severity).toBe("high");
    expect(f.find((y) => y.type === "ctr_drop")).toBeFalsy();
    expect(f.find((y) => y.type === "high_frequency")).toBeFalsy();
  });
  it("CTR caindo com frequência baixa continua como ctr_drop", () => {
    const rows = series(28, (i) => (i <= 7 ? { linkClicks: 35 } : {}));
    const f = auditAccount({ account: acc, rows, today });
    expect(f.find((y) => y.type === "ctr_drop")).toBeTruthy();
    expect(f.find((y) => y.type === "creative_fatigue")).toBeFalsy();
  });
});

describe("saturação de público", () => {
  it("frequência subindo e alcance caindo com verba igual", () => {
    const rows = series(28, (i) => (i <= 7 ? { reach: 2000 } : {}));
    const f = auditAccount({ account: acc, rows, today });
    expect(f.find((y) => y.type === "audience_saturation")).toBeTruthy();
  });
  it("não acusa quando o investimento caiu junto", () => {
    const rows = series(28, (i) => (i <= 7 ? { reach: 2000, spend: 50 } : {}));
    const f = auditAccount({ account: acc, rows, today });
    expect(f.find((y) => y.type === "audience_saturation")).toBeFalsy();
  });
});

describe("gasto acelerado (intradiário)", () => {
  const base = series(14, () => ({}));
  it("dispara quando o gasto parcial passa muito do ritmo", () => {
    const rows = [...base, { ...base[0], date: today, spend: 90 }];
    const f = auditAccount({ account: acc, rows, today, nowHour: 10 }); // esperado ~41,7
    const x = f.find((y) => y.type === "spend_accelerating");
    expect(x).toBeTruthy();
    expect(x!.fingerprint).toContain(today);
  });
  it("não dispara no ritmo normal nem sem a hora", () => {
    const rows = [...base, { ...base[0], date: today, spend: 45 }];
    expect(auditAccount({ account: acc, rows, today, nowHour: 10 }).find((y) => y.type === "spend_accelerating")).toBeFalsy();
    const fast = [...base, { ...base[0], date: today, spend: 90 }];
    expect(auditAccount({ account: acc, rows: fast, today }).find((y) => y.type === "spend_accelerating")).toBeFalsy();
  });
  it("CPL acima da meta e gasto acelerado entram nos alertas intradiários", () => {
    expect(INTRADAY_ALERT_TYPES).toContain("cost_above_goal");
    expect(INTRADAY_ALERT_TYPES).toContain("spend_accelerating");
  });
});

describe("pontuação da conta", () => {
  it("sem achados = 100 saudável", () => {
    expect(accountScore([])).toEqual({ score: 100, band: "saudavel", label: "Saudável" });
  });
  it("oportunidade não desconta; médio vira atenção", () => {
    expect(accountScore([{ severity: "opportunity" }]).score).toBe(100);
    expect(accountScore([{ severity: "medium" }, { severity: "medium" }, { severity: "low" }]).band).toBe("atencao");
  });
  it("um problema alto nunca deixa a conta como saudável", () => {
    expect(accountScore([{ severity: "high" }])).toMatchObject({ score: 85, band: "atencao" });
  });
  it("qualquer crítico deixa a conta crítica; nunca abaixo de 0", () => {
    expect(accountScore([{ severity: "critical" }]).band).toBe("critico");
    expect(accountScore(Array(10).fill({ severity: "critical" })).score).toBe(0);
  });
});

describe("alerta de concorrente (preparado)", () => {
  it("monta notificação com fingerprint por dia", () => {
    const n = competitorAlert({ clientId: "c1", clientName: "Dra. Ilma", competitorName: "Clínica X", pageId: "p1", kind: "ads_spike", adsCount: 12, previousCount: 3, detectedOn: today });
    expect(n.kind).toBe("competitor");
    expect(n.severity).toBe("medium");
    expect(n.title).toContain("de 3 para 12");
    expect(n.fingerprint).toBe(`competitor:p1:ads_spike:${today}`);
  });
});
