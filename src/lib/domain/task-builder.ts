/** Monta título e descrição padronizados das tarefas criadas pelo sistema no ClickUp. */
import type { Evidence, FindingDraft } from "./audit";

export function taskTitle(clientName: string, what: string) {
  const w = what.trim().replace(/\.$/, "");
  return `${clientName.trim()} - ${w.charAt(0).toUpperCase()}${w.slice(1)}`;
}

const STEPS: Record<string, string[]> = {
  no_delivery: ["Abrir a campanha no gerenciador.", "Conferir status de veiculação de conjuntos e anúncios.", "Verificar reprovações, saldo/pagamento, agendamento e orçamento.", "Corrigir a causa e acompanhar se as impressões voltam em até 2 horas."],
  disapproved_ads: ["Abrir cada anúncio reprovado e ler o motivo.", "Ajustar texto/imagem conforme a política indicada.", "Solicitar nova análise ou duplicar com o ajuste.", "Confirmar aprovação."],
  payment_issue: ["Abrir configurações de pagamento da conta.", "Verificar cartão, saldo pré-pago ou faturas pendentes.", "Comunicar o cliente se depender dele.", "Confirmar que a conta voltou ao status ativo."],
  cost_above_goal: ["Ordenar campanhas e conjuntos pelo custo por resultado (7 dias).", "Identificar os que mais puxam o custo para cima.", "Avaliar criativos, público e página de destino desses itens.", "Propor ajustes (com aprovação quando mexer em verba ou pausar)."],
  cost_rising: ["Comparar os últimos 7 dias com as 2 semanas anteriores por campanha.", "Identificar mudanças recentes (criativos, orçamento, público).", "Definir ajuste e registrar a hipótese."],
  spend_no_result: ["Testar o evento de conversão (pixel/tag) na página ou formulário.", "Conferir se o formulário/landing está funcionando.", "Revisar segmentação e objetivo da campanha."],
  conversion_drop: ["Testar rastreamento e formulário.", "Verificar alterações recentes nas campanhas e no site.", "Comparar entrega e custo por campanha."],
  high_frequency: ["Ver frequência por conjunto.", "Planejar novos criativos ou ampliar público.", "Subir variações e acompanhar."],
  ctr_drop: ["Listar anúncios da campanha por CTR de link.", "Identificar peças em fadiga.", "Solicitar/produzir novas variações."],
  spend_spike: ["Ver histórico de alterações da conta.", "Checar orçamentos e campanhas novas.", "Corrigir se não for intencional."],
  budget_pacing_over: ["Calcular orçamento diário restante até o fim do mês.", "Ajustar orçamentos (com aprovação).", "Informar o cliente se necessário."],
  budget_pacing_under: ["Verificar campanhas limitadas por público ou lance.", "Decidir com o cliente se a verba deve ser redistribuída."],
  low_lead_quality: ["Cruzar campanhas com status no CRM.", "Revisar perguntas do formulário e promessa do anúncio.", "Ajustar público/qualificação."],
  scale_opportunity: ["Confirmar consistência do resultado nas duas últimas semanas.", "Aplicar aumento gradual (até 20%) após aprovação.", "Acompanhar custo por resultado por 3–5 dias."],
  low_volume: ["Avaliar consolidação de campanhas/conjuntos.", "Considerar evento de otimização com mais volume.", "Evitar decisões bruscas até ter amostra."],
};

export type TaskLinks = {
  adAccountUrl?: string | null; website?: string | null; landingPages?: string[]; instagram?: string | null;
  facebook?: string | null; playbookUrl?: string | null; driveFolderUrl?: string | null; diagnosticUrl?: string | null;
};

function evidenceMd(e: Evidence) {
  const lines: string[] = [];
  if (e.period) lines.push(`- Período: ${e.period}`);
  if (e.sample) lines.push(`- Amostra: ${e.sample}`);
  for (const m of e.metrics) lines.push(`- ${m.label}: **${m.current}**${m.baseline ? ` (referência: ${m.baseline})` : ""}${m.note ? ` — ${m.note}` : ""}`);
  return lines.join("\n");
}

const link = (label: string, url?: string | null) => `- ${label}: ${url ? url : "_não cadastrado_"}`;

export function taskDescription(f: Pick<FindingDraft, "type" | "title" | "what" | "action" | "evidence" | "risk" | "confidence">, ctx: {
  clientName: string; accountName: string; platform: string; links: TaskLinks; attachments?: string[];
}) {
  const steps = STEPS[f.type] ?? [f.action];
  return [
    `## Contexto`, `Auditoria automática do MediaOps AI identificou: **${f.title}** na conta "${ctx.accountName}" (${ctx.platform === "meta" ? "Meta Ads" : "Google Ads"}) do cliente ${ctx.clientName}.`,
    `## Problema`, f.what,
    `## Por que precisa ser feito`, f.risk,
    `## Objetivo`, f.action,
    `## Como executar`, steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
    `## Informações de apoio`, evidenceMd(f.evidence), `- Grau de confiança: ${f.confidence}`,
    `## Critério de conclusão`, conclusion(f.type),
    `## Links úteis`, [
      link("Conta de anúncios", ctx.links.adAccountUrl), link("Site", ctx.links.website),
      link("Landing pages", ctx.links.landingPages?.length ? ctx.links.landingPages.join(", ") : null),
      link("Instagram", ctx.links.instagram), link("Facebook", ctx.links.facebook),
      link("Playbook", ctx.links.playbookUrl), link("Pasta do Google Drive", ctx.links.driveFolderUrl),
      link("Diagnóstico no MediaOps", ctx.links.diagnosticUrl),
    ].join("\n"),
    `## Anexos`, ctx.attachments?.length ? ctx.attachments.map((a) => `- ${a}`).join("\n") : "_Nenhum anexo disponível._",
  ].join("\n\n");
}

function conclusion(type: string) {
  switch (type) {
    case "no_delivery": return "Campanha voltou a registrar impressões e a causa foi documentada.";
    case "disapproved_ads": return "Todos os anúncios aprovados ou substituídos.";
    case "payment_issue": return "Conta ativa, sem pendência de pagamento.";
    case "scale_opportunity": return "Decisão registrada (escalar ou não) e, se escalado, custo acompanhado por 3–5 dias.";
    default: return "Causa identificada, ajuste aplicado ou decisão registrada, e o alerta deixou de aparecer na auditoria seguinte.";
  }
}

export function adAccountUrl(platform: string, externalId: string) {
  if (platform === "meta") return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${externalId.replace(/^act_/, "")}`;
  return `https://ads.google.com/aw/overview (ID da conta: ${externalId})`;
}
