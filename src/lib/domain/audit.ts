/**
 * Motor de auditoria. Funções puras: recebem métricas já coletadas e devolvem achados com
 * evidências, grau de confiança e risco. Nenhuma recomendação de pausar/escalar é feita com
 * amostra pequena — nesses casos o achado vira "amostra insuficiente" ou não é emitido.
 */
import { addDays, daysInMonth } from "./dates";
import type { Thresholds } from "@/db/schema";

export type Severity = "critical" | "high" | "medium" | "low" | "opportunity";
export type Confidence = "alta" | "média" | "baixa";

export type Evidence = {
  period?: string;
  metrics: { label: string; current: string; baseline?: string; note?: string }[];
  sample?: string;
};

export type FindingDraft = {
  type: string;
  fingerprint: string;
  severity: Severity;
  title: string;
  what: string;
  action: string;
  evidence: Evidence;
  confidence: Confidence;
  risk: string;
  entityId?: string;
  suggestedApproval?: { actionType: string; payload: Record<string, unknown>; impact: string; risks: string };
  complexity: "simple" | "moderate" | "complex";
};

export type AuditRow = {
  date: string; campaignId: string; campaignName: string; campaignStatus?: string | null;
  spend: number; impressions: number; reach?: number | null; linkClicks: number;
  leads: number; qualifiedLeads?: number | null; purchases: number; revenue: number;
};

export type AuditAccount = {
  id: string; clientName: string; name: string; platform: "meta" | "google";
  objective: string; goalType: "CPA" | "CPL" | "ROAS" | null; goalValue: number | null;
  monthlyBudget: number | null; currency?: string | null;
};

export type AuditSnapshot = {
  accountStatus?: string | null;
  paymentIssue?: string | null;
  disapprovedAds: { id: string; name: string; reason?: string }[];
  activeCampaigns: { id: string; name: string; status: string; dailyBudget?: number | null }[];
};

export const DEFAULT_THRESHOLDS: Required<Thresholds> = {
  cpaTolerancePct: 20,
  minConversions: 10,
  frequencyMax: 3.5,
  ctrDropPct: 30,
  spendSpikeMultiplier: 1.8,
  budgetAlertPct: 90,
};

export const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, opportunity: 3, low: 4 };

type Agg = { spend: number; impressions: number; reach: number; clicks: number; leads: number; qualified: number | null; purchases: number; revenue: number; days: number };

function aggregate(rows: AuditRow[]): Agg {
  const a: Agg = { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, qualified: null, purchases: 0, revenue: 0, days: new Set(rows.map((r) => r.date)).size };
  for (const r of rows) {
    a.spend += r.spend; a.impressions += r.impressions; a.reach += r.reach ?? 0; a.clicks += r.linkClicks;
    a.leads += r.leads; a.purchases += r.purchases; a.revenue += r.revenue;
    if (r.qualifiedLeads != null) a.qualified = (a.qualified ?? 0) + r.qualifiedLeads;
  }
  return a;
}

const inRange = (rows: AuditRow[], from: string, to: string) => rows.filter((r) => r.date >= from && r.date <= to);

export function money(v: number, currency = "BRL") {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency, maximumFractionDigits: 2 }).format(v);
}
const pct = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(0)}%`;
const n0 = (v: number) => new Intl.NumberFormat("pt-BR").format(Math.round(v));

function confidenceFor(conversions: number, min: number): Confidence {
  if (conversions >= min * 3) return "alta";
  if (conversions >= min) return "média";
  return "baixa";
}

/** Qual é o "resultado" da conta, conforme meta e objetivo. */
export function resultOf(acc: AuditAccount) {
  if (acc.goalType === "ROAS" || acc.objective === "sales") return { key: "purchases" as const, label: "compras", costLabel: "CPA" };
  if (acc.goalType === "CPA" && acc.objective !== "leads") return { key: "purchases" as const, label: "compras", costLabel: "CPA" };
  return { key: "leads" as const, label: "leads", costLabel: acc.goalType === "CPA" ? "CPA" : "CPL" };
}

export function auditAccount(input: {
  account: AuditAccount; rows: AuditRow[]; snapshot?: AuditSnapshot | null; today: string; thresholds?: Thresholds;
  /** Hora local atual (0–23). Quando informada, habilita a regra intradiária de gasto acelerado no dia. */
  nowHour?: number;
}): FindingDraft[] {
  const { account: acc, rows, snapshot, today } = input;
  const th = { ...DEFAULT_THRESHOLDS, ...(input.thresholds ?? {}) };
  const cur = acc.currency || "BRL";
  const out: FindingDraft[] = [];
  const fp = (type: string, entity = "account") => `${acc.id}:${type}:${entity}`;
  const yesterday = addDays(today, -1);
  const l7from = addDays(today, -7);
  const p14from = addDays(today, -21), p14to = addDays(today, -8);
  const res = resultOf(acc);

  // 1) Pagamento / status da conta
  if (snapshot?.paymentIssue) {
    out.push({
      type: "payment_issue", fingerprint: fp("payment_issue"), severity: "critical",
      title: "Problema de pagamento na conta", what: `A plataforma indica: ${snapshot.paymentIssue}.`,
      action: "Verificar forma de pagamento e saldo da conta.", evidence: { metrics: [{ label: "Status da conta", current: snapshot.accountStatus ?? "—" }] },
      confidence: "alta", risk: "Anúncios podem parar de veicular até a regularização.", complexity: "simple",
    });
  }

  // 2) Anúncios reprovados
  if (snapshot && snapshot.disapprovedAds.length > 0) {
    const names = snapshot.disapprovedAds.slice(0, 5).map((a) => a.name).join(", ");
    out.push({
      type: "disapproved_ads", fingerprint: fp("disapproved_ads"), severity: "high",
      title: `${snapshot.disapprovedAds.length} anúncio(s) reprovado(s)`, what: `Reprovados: ${names}.`,
      action: "Verificar motivo da reprovação, ajustar o anúncio e solicitar nova análise.",
      evidence: { metrics: snapshot.disapprovedAds.slice(0, 10).map((a) => ({ label: a.name, current: "Reprovado", note: a.reason })) },
      confidence: "alta", risk: "Perda de entrega nos conjuntos que dependem desses anúncios.", complexity: "simple",
    });
  }

  // 3) Campanhas ativas sem entrega ontem
  if (snapshot) {
    const yRows = rows.filter((r) => r.date === yesterday);
    for (const c of snapshot.activeCampaigns) {
      const yr = yRows.find((r) => r.campaignId === c.id);
      const hadBefore = inRange(rows.filter((r) => r.campaignId === c.id), addDays(today, -8), addDays(today, -2)).some((r) => r.impressions > 0);
      if (!yr || yr.impressions === 0) {
        out.push({
          type: "no_delivery", fingerprint: fp("no_delivery", c.id), entityId: c.id, severity: "critical",
          title: "Campanha ativa sem entrega", what: `"${c.name}" está ativa e não teve impressões ontem${hadBefore ? " (entregava nos dias anteriores)" : ""}.`,
          action: "Verificar aprovação dos anúncios, saldo, público, agendamento e limites de orçamento.",
          evidence: { period: yesterday, metrics: [{ label: "Impressões ontem", current: "0" }, { label: "Status", current: c.status }] },
          confidence: "alta", risk: "Campanha parada sem gerar resultados.", complexity: "simple",
        });
      }
    }
  }

  const l7 = aggregate(inRange(rows, l7from, yesterday));
  const p14 = aggregate(inRange(rows, p14from, p14to));
  const l7res = l7[res.key], p14res = p14[res.key];

  // 4) Custo por resultado acima da meta
  if (acc.goalValue && acc.goalType && acc.goalType !== "ROAS" && l7.spend > 0) {
    const cost = l7res > 0 ? l7.spend / l7res : Infinity;
    const limit = acc.goalValue * (1 + th.cpaTolerancePct / 100);
    if (l7res >= th.minConversions && cost > limit) {
      out.push({
        type: "cost_above_goal", fingerprint: fp("cost_above_goal"), severity: cost > acc.goalValue * 1.5 ? "high" : "medium",
        title: `${res.costLabel} acima da meta`,
        what: `${res.costLabel} dos últimos 7 dias em ${money(cost, cur)} (meta ${money(acc.goalValue, cur)}).`,
        action: "Revisar campanhas e criativos com maior custo por resultado; checar público e página de destino.",
        evidence: { period: `${l7from} a ${yesterday}`, sample: `${n0(l7res)} ${res.label}`, metrics: [
          { label: res.costLabel, current: money(cost, cur), baseline: `meta ${money(acc.goalValue, cur)}` },
          { label: "Investimento", current: money(l7.spend, cur) },
          { label: res.label, current: n0(l7res) },
        ] },
        confidence: confidenceFor(l7res, th.minConversions), risk: "Manter assim consome verba com retorno abaixo do esperado.", complexity: "moderate",
      });
    } else if (l7res === 0 && l7.spend >= acc.goalValue * 2) {
      out.push({
        type: "spend_no_result", fingerprint: fp("spend_no_result"), severity: "high",
        title: `Investimento sem ${res.label}`,
        what: `${money(l7.spend, cur)} investidos em 7 dias sem nenhum(a) ${res.label.replace(/s$/, "")} registrado(a).`,
        action: "Verificar rastreamento de conversões, formulário/página e segmentação.",
        evidence: { period: `${l7from} a ${yesterday}`, metrics: [{ label: "Investimento", current: money(l7.spend, cur) }, { label: res.label, current: "0" }] },
        confidence: "média", risk: "Pode ser falha de rastreamento ou campanha sem tração.", complexity: "moderate",
      });
    }
  }

  // 5) Custo por resultado subindo vs histórico (independe de meta)
  if (l7res >= th.minConversions && p14res >= th.minConversions) {
    const c7 = l7.spend / l7res, c14 = p14.spend / p14res;
    const delta = c7 / c14 - 1;
    if (delta >= 0.3 && !out.some((f) => f.type === "cost_above_goal")) {
      out.push({
        type: "cost_rising", fingerprint: fp("cost_rising"), severity: "medium",
        title: `${res.costLabel} em crescimento`, what: `${res.costLabel} subiu ${pct(delta)} frente às duas semanas anteriores.`,
        action: "Comparar campanhas e criativos para localizar a origem do aumento.",
        evidence: { period: `${l7from} a ${yesterday} vs ${p14from} a ${p14to}`, sample: `${n0(l7res)} vs ${n0(p14res)} ${res.label}`, metrics: [
          { label: res.costLabel, current: money(c7, cur), baseline: money(c14, cur) },
        ] },
        confidence: confidenceFor(Math.min(l7res, p14res), th.minConversions), risk: "Tendência pode continuar se não houver ajuste.", complexity: "moderate",
      });
    }
  }

  // 6) ROAS abaixo da meta
  if (acc.goalType === "ROAS" && acc.goalValue && l7.purchases >= th.minConversions && l7.spend > 0) {
    const roas = l7.revenue / l7.spend;
    if (roas < acc.goalValue * (1 - th.cpaTolerancePct / 100)) {
      out.push({
        type: "roas_below_goal", fingerprint: fp("roas_below_goal"), severity: roas < acc.goalValue * 0.6 ? "high" : "medium",
        title: "ROAS abaixo da meta", what: `ROAS de ${roas.toFixed(2)} nos últimos 7 dias (meta ${acc.goalValue.toFixed(2)}).`,
        action: "Revisar campanhas com menor retorno, ofertas e públicos.",
        evidence: { period: `${l7from} a ${yesterday}`, sample: `${n0(l7.purchases)} compras`, metrics: [
          { label: "ROAS atribuído", current: roas.toFixed(2), baseline: `meta ${acc.goalValue.toFixed(2)}` },
          { label: "Receita atribuída", current: money(l7.revenue, cur), note: "Receita atribuída pela plataforma, não é o faturamento total." },
        ] },
        confidence: confidenceFor(l7.purchases, th.minConversions), risk: "Retorno abaixo do esperado sobre a verba.", complexity: "moderate",
      });
    }
  }

  // 7) Queda de conversões (volume) vs histórico, com amostra mínima
  if (p14res >= th.minConversions * 2 && l7.spend > 0) {
    const perDay7 = l7res / Math.max(1, l7.days), perDay14 = p14res / Math.max(1, p14.days);
    const spendDay7 = l7.spend / Math.max(1, l7.days), spendDay14 = p14.spend / Math.max(1, p14.days);
    const drop = perDay7 / perDay14 - 1;
    if (drop <= -0.35 && spendDay7 >= spendDay14 * 0.8) {
      out.push({
        type: "conversion_drop", fingerprint: fp("conversion_drop"), severity: "high",
        title: `Queda de ${res.label}`, what: `${res.label.charAt(0).toUpperCase() + res.label.slice(1)} por dia caíram ${Math.abs(drop * 100).toFixed(0)}% com investimento similar.`,
        action: "Verificar rastreamento, página de destino, formulário e mudanças recentes nas campanhas.",
        evidence: { period: `${l7from} a ${yesterday} vs ${p14from} a ${p14to}`, metrics: [
          { label: `${res.label}/dia`, current: perDay7.toFixed(1), baseline: perDay14.toFixed(1) },
          { label: "Investimento/dia", current: money(spendDay7, cur), baseline: money(spendDay14, cur) },
        ] },
        confidence: confidenceFor(p14res, th.minConversions), risk: "Perda de volume de resultados.", complexity: "moderate",
      });
    }
  }

  // 8) Frequência alta (Meta)
  if (acc.platform === "meta" && l7.reach > 0 && l7.impressions >= 10000) {
    const freq = l7.impressions / l7.reach;
    if (freq > th.frequencyMax) {
      out.push({
        type: "high_frequency", fingerprint: fp("high_frequency"), severity: "medium",
        title: "Frequência elevada", what: `Frequência aproximada de ${freq.toFixed(1)} em 7 dias.`,
        action: "Renovar criativos ou ampliar público para reduzir saturação.",
        evidence: { period: `${l7from} a ${yesterday}`, metrics: [{ label: "Frequência (impressões/alcance)", current: freq.toFixed(1), baseline: `limite ${th.frequencyMax}`, note: "Alcance somado entre dias/campanhas é aproximado." }] },
        confidence: "média", risk: "Fadiga do público e aumento de custo.", complexity: "moderate",
      });
    }
  }

  // 9) Fadiga de criativo (frequência alta + CTR caindo) ou, sem frequência alta, só queda de CTR — por campanha
  const campIds = [...new Set(rows.map((r) => r.campaignId))];
  for (const cid of campIds) {
    const cr = rows.filter((r) => r.campaignId === cid);
    const a = aggregate(inRange(cr, l7from, yesterday)), b = aggregate(inRange(cr, p14from, p14to));
    if (a.impressions < 5000 || b.impressions < 5000) continue;
    const ctrA = a.clicks / a.impressions, ctrB = b.clicks / b.impressions;
    if (ctrB <= 0) continue;
    const ctrDelta = ctrA / ctrB - 1;
    const name = cr[cr.length - 1].campaignName;
    const freq = acc.platform === "meta" && a.reach > 0 ? a.impressions / a.reach : null;
    const period = `${l7from} a ${yesterday} vs ${p14from} a ${p14to}`;
    if (freq != null && freq >= th.frequencyMax * 0.75 && ctrDelta <= -0.2) {
      out.push({
        type: "creative_fatigue", fingerprint: fp("creative_fatigue", cid), entityId: cid,
        severity: freq > th.frequencyMax && ctrDelta <= -th.ctrDropPct / 100 ? "high" : "medium",
        title: "Fadiga de criativo", what: `"${name}": frequência de ${freq.toFixed(1)} em 7 dias e CTR de link ${pct(ctrDelta)} — o público já viu demais os mesmos anúncios.`,
        action: "Subir novos criativos (novo gancho/formato) e pausar os anúncios com CTR mais baixo depois que os novos entregarem.",
        evidence: { period, sample: `${n0(a.impressions)} impressões`, metrics: [
          { label: "Frequência (impressões/alcance)", current: freq.toFixed(1), baseline: `limite ${th.frequencyMax}`, note: "Alcance somado entre dias é aproximado." },
          { label: "CTR de link", current: `${(ctrA * 100).toFixed(2)}%`, baseline: `${(ctrB * 100).toFixed(2)}%` },
        ] },
        confidence: a.impressions > 20000 ? "alta" : "média", risk: "Custo por resultado tende a subir enquanto os mesmos criativos rodarem.", complexity: "moderate",
      });
      continue;
    }
    if (ctrDelta <= -th.ctrDropPct / 100) {
      out.push({
        type: "ctr_drop", fingerprint: fp("ctr_drop", cid), entityId: cid, severity: "medium",
        title: "Criativos perdendo desempenho", what: `CTR de link da campanha "${name}" caiu ${pct(ctrDelta)}.`,
        action: "Analisar os anúncios da campanha e preparar novas variações de criativo.",
        evidence: { period, sample: `${n0(a.impressions)} impressões`, metrics: [
          { label: "CTR de link", current: `${(ctrA * 100).toFixed(2)}%`, baseline: `${(ctrB * 100).toFixed(2)}%` },
        ] },
        confidence: a.impressions > 20000 ? "alta" : "média", risk: "Tende a elevar o custo por resultado.", complexity: "moderate",
      });
    }
  }

  // 9b) Saturação de público (Meta): frequência subindo e alcance diário caindo com investimento parecido
  if (acc.platform === "meta" && l7.reach > 0 && p14.reach > 0 && l7.impressions >= 10000) {
    const f7 = l7.impressions / l7.reach, f14 = p14.impressions / p14.reach;
    const r7 = l7.reach / Math.max(1, l7.days), r14 = p14.reach / Math.max(1, p14.days);
    const s7 = l7.spend / Math.max(1, l7.days), s14 = p14.spend / Math.max(1, p14.days);
    if (f7 >= f14 * 1.25 && r7 <= r14 * 0.8 && s7 >= s14 * 0.8) {
      out.push({
        type: "audience_saturation", fingerprint: fp("audience_saturation"), severity: "medium",
        title: "Público saturando", what: `Frequência subiu de ${f14.toFixed(1)} para ${f7.toFixed(1)} e o alcance diário caiu ${Math.abs((r7 / r14 - 1) * 100).toFixed(0)}% com investimento parecido.`,
        action: "Ampliar o público (lookalike maior, interesses novos ou aberto) ou reduzir verba até renovar públicos e criativos.",
        evidence: { period: `${l7from} a ${yesterday} vs ${p14from} a ${p14to}`, metrics: [
          { label: "Frequência", current: f7.toFixed(1), baseline: f14.toFixed(1) },
          { label: "Alcance/dia", current: n0(r7), baseline: n0(r14), note: "Alcance somado entre dias/campanhas é aproximado." },
          { label: "Investimento/dia", current: money(s7, cur), baseline: money(s14, cur) },
        ] },
        confidence: "média", risk: "Mais verba no mesmo público tende a encarecer cada resultado.", complexity: "moderate",
      });
    }
  }

  // 10) Aumento anormal de gasto ontem
  const yAgg = aggregate(inRange(rows, yesterday, yesterday));
  const prev7 = aggregate(inRange(rows, addDays(today, -8), addDays(today, -2)));
  const avgPrev = prev7.days ? prev7.spend / prev7.days : 0;
  if (avgPrev > 20 && yAgg.spend > avgPrev * th.spendSpikeMultiplier) {
    out.push({
      type: "spend_spike", fingerprint: fp("spend_spike"), severity: "high",
      title: "Aumento anormal de gasto", what: `Gasto de ontem (${money(yAgg.spend, cur)}) foi ${(yAgg.spend / avgPrev).toFixed(1)}× a média diária.`,
      action: "Verificar alterações de orçamento e campanhas novas.",
      evidence: { period: yesterday, metrics: [{ label: "Gasto ontem", current: money(yAgg.spend, cur), baseline: `média ${money(avgPrev, cur)}/dia` }] },
      confidence: "alta", risk: "Consumo acelerado da verba mensal.", complexity: "simple",
    });
  }

  // 10b) Gasto acelerado hoje (intradiário): gasto parcial do dia muito acima do ritmo esperado para a hora
  if (input.nowHour != null && input.nowHour >= 6) {
    const tAgg = aggregate(inRange(rows, today, today));
    const last7 = aggregate(inRange(rows, l7from, yesterday));
    const avgDay = last7.days ? last7.spend / last7.days : 0;
    const expected = avgDay * (input.nowHour / 24);
    if (avgDay > 20 && tAgg.spend >= avgDay * 0.5 && tAgg.spend > expected * 1.6) {
      out.push({
        type: "spend_accelerating", fingerprint: fp("spend_accelerating", today), severity: tAgg.spend > avgDay * 1.2 ? "high" : "medium",
        title: "Gasto acelerado hoje", what: `Até ${String(input.nowHour).padStart(2, "0")}h foram gastos ${money(tAgg.spend, cur)}, ${(tAgg.spend / Math.max(1, expected)).toFixed(1)}× o esperado para o horário (média ${money(avgDay, cur)}/dia).`,
        action: "Conferir orçamentos alterados, campanhas novas ou com limite de custo removido; ajustar antes do fim do dia.",
        evidence: { period: today, metrics: [
          { label: "Gasto parcial hoje", current: money(tAgg.spend, cur), baseline: `esperado ${money(expected, cur)}` },
          { label: "Média diária (7d)", current: money(avgDay, cur) },
        ] },
        confidence: "média", risk: "Pode consumir a verba do dia (ou do mês) mais cedo que o planejado.", complexity: "simple",
      });
    }
  }

  // 11) Ritmo do orçamento mensal
  if (acc.monthlyBudget && acc.monthlyBudget > 0) {
    const monthStart = today.slice(0, 8) + "01";
    const mtdRows = inRange(rows, monthStart, yesterday);
    const elapsed = Number(yesterday.slice(8, 10));
    if (yesterday >= monthStart && elapsed >= 3) {
      const mtd = aggregate(mtdRows).spend;
      const dim = daysInMonth(today);
      const projection = (mtd / elapsed) * dim;
      const usedPct = (mtd / acc.monthlyBudget) * 100;
      if (usedPct >= th.budgetAlertPct || projection > acc.monthlyBudget * 1.1) {
        out.push({
          type: "budget_pacing_over", fingerprint: fp("budget_pacing_over"), severity: usedPct >= 100 ? "high" : "medium",
          title: usedPct >= th.budgetAlertPct ? "Orçamento próximo do limite" : "Projeção acima do orçamento",
          what: `${usedPct.toFixed(0)}% do orçamento mensal usado; projeção de ${money(projection, cur)} para o mês (orçamento ${money(acc.monthlyBudget, cur)}).`,
          action: "Ajustar orçamentos diários para fechar o mês dentro do planejado.",
          evidence: { period: `${monthStart} a ${yesterday}`, metrics: [
            { label: "Realizado no mês", current: money(mtd, cur), baseline: money(acc.monthlyBudget, cur) },
            { label: "Média diária", current: money(mtd / elapsed, cur) },
            { label: "Projeção", current: money(projection, cur) },
          ] },
          confidence: elapsed >= 7 ? "alta" : "média", risk: "Estourar o orçamento acordado com o cliente.", complexity: "simple",
        });
      } else if (elapsed >= 10 && projection < acc.monthlyBudget * 0.7) {
        out.push({
          type: "budget_pacing_under", fingerprint: fp("budget_pacing_under"), severity: "low",
          title: "Investimento abaixo do planejado", what: `Projeção de ${money(projection, cur)} para o mês (orçamento ${money(acc.monthlyBudget, cur)}).`,
          action: "Avaliar se a subentrega é intencional ou se há limitação de público/orçamento diário.",
          evidence: { period: `${monthStart} a ${yesterday}`, metrics: [{ label: "Projeção", current: money(projection, cur), baseline: money(acc.monthlyBudget, cur) }] },
          confidence: "média", risk: "Verba planejada não utilizada.", complexity: "simple",
        });
      }
    }
  }

  // 12) Leads vs leads qualificados (somente com dados de CRM)
  if (l7.qualified != null && l7.leads >= th.minConversions) {
    const q = l7.qualified / l7.leads;
    if (q < 0.25) {
      out.push({
        type: "low_lead_quality", fingerprint: fp("low_lead_quality"), severity: "medium",
        title: "Baixa taxa de leads qualificados", what: `Apenas ${(q * 100).toFixed(0)}% dos leads foram qualificados.`,
        action: "Revisar público, perguntas do formulário e promessa do anúncio.",
        evidence: { period: `${l7from} a ${yesterday}`, metrics: [{ label: "Leads", current: n0(l7.leads) }, { label: "Qualificados", current: n0(l7.qualified) }] },
        confidence: confidenceFor(l7.leads, th.minConversions), risk: "Otimizar só por volume pode piorar a qualidade.", complexity: "moderate",
      });
    }
  }

  // 13) Oportunidade: campanha consistente abaixo da meta, com amostra suficiente
  if (acc.goalValue && acc.goalType && acc.goalType !== "ROAS") {
    for (const cid of campIds) {
      const cr = inRange(rows.filter((r) => r.campaignId === cid), addDays(today, -14), yesterday);
      const a = aggregate(cr);
      const r = a[res.key];
      if (r < th.minConversions * 2 || a.spend <= 0) continue;
      const cost = a.spend / r;
      const half1 = aggregate(inRange(cr, addDays(today, -14), addDays(today, -8)));
      const half2 = aggregate(inRange(cr, addDays(today, -7), yesterday));
      const consistent = half1[res.key] > 0 && half2[res.key] > 0
        && half1.spend / half1[res.key] <= acc.goalValue && half2.spend / half2[res.key] <= acc.goalValue;
      if (cost <= acc.goalValue * 0.7 && consistent) {
        const name = cr[cr.length - 1]?.campaignName ?? cid;
        const camp = snapshot?.activeCampaigns.find((c) => c.id === cid);
        out.push({
          type: "scale_opportunity", fingerprint: fp("scale_opportunity", cid), entityId: cid, severity: "opportunity",
          title: "Oportunidade de escala", what: `"${name}" com ${res.costLabel} de ${money(cost, cur)} em 14 dias, abaixo da meta nas duas semanas.`,
          action: "Avaliar aumento gradual de orçamento (até 20%) e acompanhar por 3–5 dias.",
          evidence: { period: `${addDays(today, -14)} a ${yesterday}`, sample: `${n0(r)} ${res.label}`, metrics: [
            { label: res.costLabel, current: money(cost, cur), baseline: `meta ${money(acc.goalValue, cur)}` },
            { label: "Investimento 14d", current: money(a.spend, cur) },
          ] },
          confidence: confidenceFor(r, th.minConversions), risk: "Aumentos bruscos podem reiniciar aprendizado e elevar o custo.", complexity: "simple",
          suggestedApproval: camp?.dailyBudget ? {
            actionType: "meta_update_budget",
            payload: { campaignId: cid, fromDailyBudget: camp.dailyBudget, toDailyBudget: Math.round(camp.dailyBudget * 1.2 * 100) / 100 },
            impact: `Orçamento diário de ${money(camp.dailyBudget, cur)} para ${money(camp.dailyBudget * 1.2, cur)} (+20%).`,
            risks: "Custo por resultado pode subir durante a readaptação.",
          } : undefined,
        });
      }
    }
  }

  // 14) Volume baixo: registra como informação (não recomenda pausar/escalar)
  const l14 = aggregate(inRange(rows, addDays(today, -14), yesterday));
  if (l14.spend > 0 && l14[res.key] > 0 && l14[res.key] < th.minConversions && !out.some((f) => f.type === "spend_no_result")) {
    out.push({
      type: "low_volume", fingerprint: fp("low_volume"), severity: "low",
      title: "Amostra pequena de conversões", what: `Apenas ${n0(l14[res.key])} ${res.label} em 14 dias — dados insuficientes para conclusões fortes.`,
      action: "Evitar mudanças bruscas; considerar evento de otimização mais alto no funil ou consolidar campanhas.",
      evidence: { period: `${addDays(today, -14)} a ${yesterday}`, metrics: [{ label: res.label, current: n0(l14[res.key]), baseline: `mínimo ${th.minConversions}` }] },
      confidence: "alta", risk: "Decisões com pouca amostra tendem a ser enganosas.", complexity: "simple",
    });
  }

  // Evita achados redundantes: fadiga/saturação já explicam a frequência alta.
  const final = out.some((f) => f.type === "audience_saturation" || f.type === "creative_fatigue") ? out.filter((f) => f.type !== "high_frequency") : out;
  return final.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
}

/** Pontuação de saúde da conta (0–100) a partir dos achados abertos. Oportunidades não descontam. */
export const SCORE_PENALTY: Record<Severity, number> = { critical: 30, high: 15, medium: 7, low: 2, opportunity: 0 };
export type ScoreBand = "saudavel" | "atencao" | "critico";
export function accountScore(findings: { severity: Severity | string }[]): { score: number; band: ScoreBand; label: string } {
  let p = 0;
  for (const f of findings) p += SCORE_PENALTY[f.severity as Severity] ?? 0;
  const score = Math.max(0, Math.min(100, 100 - p));
  const band: ScoreBand = findings.some((f) => f.severity === "critical") || score < 60 ? "critico"
    : findings.some((f) => f.severity === "high") || score < 85 ? "atencao" : "saudavel";
  return { score, band, label: band === "saudavel" ? "Saudável" : band === "atencao" ? "Atenção" : "Crítico" };
}

/** Notificar de novo apenas se nunca notificado, se piorou de severidade ou após 24h ainda aberto (críticos). */
export function shouldNotify(f: { severity: Severity; notifiedAt: Date | null; notifiedSeverity: string | null }, now: Date) {
  if (f.severity === "low" || f.severity === "opportunity") return false;
  if (!f.notifiedAt) return true;
  const prev = (f.notifiedSeverity ?? "low") as Severity;
  if (SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[prev]) return true;
  return f.severity === "critical" && now.getTime() - f.notifiedAt.getTime() > 24 * 3600 * 1000;
}
