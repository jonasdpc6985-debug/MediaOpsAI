/**
 * Tipos de alerta e montagem de notificações que não vêm da auditoria de contas.
 * O alerta de concorrente fica pronto para a fase Benchmark + Radar (Biblioteca de Anúncios):
 * o coletor ainda não existe; quando existir, basta chamar `competitorAlert` e `notify`.
 */
export type AlertKind = "finding" | "summary" | "integration" | "competitor";

/** Achados que também disparam alerta na verificação intradiária (fora da rotina das 08h). */
export const INTRADAY_ALERT_TYPES = [
  "no_delivery", "disapproved_ads", "payment_issue", "spend_spike", "budget_pacing_over", "conversion_drop",
  "cost_above_goal", "spend_accelerating",
] as const;

export type CompetitorEvent = {
  clientId: string; clientName: string; competitorName: string; pageId: string;
  kind: "new_ads" | "ads_spike" | "new_offer";
  adsCount: number; previousCount?: number; sampleText?: string; detectedOn: string; libraryUrl?: string;
};

export function competitorAlert(e: CompetitorEvent) {
  const what = e.kind === "new_ads" ? `${e.adsCount} anúncio(s) novo(s) no ar`
    : e.kind === "ads_spike" ? `anúncios ativos foram de ${e.previousCount ?? 0} para ${e.adsCount}`
    : "nova oferta detectada nos anúncios";
  return {
    kind: "competitor" as AlertKind,
    severity: e.kind === "ads_spike" ? "medium" : "low",
    title: `${e.clientName}: concorrente ${e.competitorName} — ${what}`,
    body: e.sampleText ? `Trecho: "${e.sampleText.slice(0, 140)}"` : "Veja os anúncios na Biblioteca de Anúncios.",
    link: e.libraryUrl ?? `/radar?cliente=${e.clientId}`,
    fingerprint: `competitor:${e.pageId}:${e.kind}:${e.detectedOn}`,
  };
}
