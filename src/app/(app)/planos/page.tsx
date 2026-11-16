import { Roadmap } from "@/components/roadmap";
export default function Page() {
  return <Roadmap title="Planos de Mídia" phase={4} intro="Gerado automaticamente a partir de tarefas “subir campanha”."
    items={["Leitura integral da seção “Empresa e produto” do playbook localizado", "Escolha justificada de plataforma (Meta, Google ou ambas) conforme verba e intenção", "Cenário mínimo e cenário recomendado de orçamento, com limitações explícitas", "Estrutura de campanhas para Meta e Google (conjuntos, públicos, palavras-chave, negativas, lances)", "Indicadores separados em metas confirmadas, referências históricas e hipóteses", "Cronograma, riscos e dependências", "Página própria com edição, aprovação, PDF e vínculo à tarefa do ClickUp"]}
    ready={[{ label: "Minhas Tarefas → Preparar contexto (já localiza o playbook)", href: "/tarefas" }, { label: "Cadastro de clientes e playbooks", href: "/clientes" }]} />;
}
