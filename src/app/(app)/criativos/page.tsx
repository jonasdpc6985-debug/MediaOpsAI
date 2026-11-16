import { Roadmap } from "@/components/roadmap";
export default function Page() {
  return <Roadmap title="Criativos e Copys" phase={4} intro="Matriz criativa e copys editáveis por cliente."
    items={["Matriz criativa por nicho e plataforma (quantidade de peças definida caso a caso)", "Por peça: objetivo, público, dor/desejo, ângulo, formato, conceito visual, headline, texto, CTA", "Copys de estáticos, carrosséis (card a card), roteiros de vídeo por cena", "Google Search: títulos e descrições respeitando limites de caracteres, sitelinks e frases de destaque", "Tudo editável e exportável antes da publicação"]}
    ready={[{ label: "Auditoria → alertas de queda de CTR (fadiga de criativos)", href: "/auditoria" }]} />;
}
