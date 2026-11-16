import { Roadmap } from "@/components/roadmap";
export default function Page() {
  return <Roadmap title="Rastreamento" phase={6} intro="Assistente de implementação e validação de conversões."
    items={["Fluxo guiado: “Qual cliente?” → “O que configurar?” (GTM, GA4, Google Ads, Meta Pixel, CAPI, formulários, WhatsApp, compras, auditoria)", "Detecção de tecnologia da página e de tags existentes/duplicadas", "Criação de tags, acionadores e variáveis via Google Tag Manager API (publicação só com aprovação)", "Distinção entre clique, tentativa de envio e envio concluído em formulários", "Compras com valor, moeda, ID do pedido e deduplicação", "Checklist de validação (Preview, DebugView, Diagnóstico de eventos) — sem “100%” enquanto houver pendência"]}
    ready={[{ label: "Auditoria → alerta “investimento sem conversões” (indício de falha de rastreamento)", href: "/auditoria" }]} />;
}
