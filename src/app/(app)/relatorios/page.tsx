import { Roadmap } from "@/components/roadmap";
export default function Page() {
  return <Roadmap title="Relatórios" phase={5} intro="Apresentações 16:9 (1920×1080) geradas a partir dos dados reais."
    items={["Filtros por cliente, conta, plataforma, período e comparação (hoje, ontem, 7/14/30 dias, mês atual/anterior, personalizado)", "Slides adaptáveis: capa, resumo executivo, indicadores, evolução, campanhas, criativos, análise, otimizações reais, próximos passos, encerramento", "Edição de títulos, comentários, métricas e ordem antes de exportar", "Exportação PDF, PPTX editável e PNG 1920×1080", "Modelos reutilizáveis; nenhum resultado ou ação inventados"]}
    ready={[{ label: "Contas → gráficos de 30 dias e tabela de campanhas", href: "/contas" }, { label: "Histórico de otimizações registradas", href: "/historico" }]} />;
}
