"use client";
/** Tour interativo: destaca elementos (data-tour="…"), navega entre páginas e explica cada parte. */
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { X, ArrowLeft, ArrowRight, GraduationCap } from "lucide-react";

type Step = { path: string; target?: string; title: string; body: string; tip?: string };

export const STEPS: Step[] = [
  { path: "/", title: "Bem-vindo ao MediaOps AI 👋", body: "Este tour mostra, na prática, onde fica cada coisa e o que fazer em cada tela. Leva uns 3 minutos. Você pode sair a qualquer momento e retomar pelo botão “Tour” no topo.", tip: "Use as setas do teclado ← → para navegar." },
  { path: "/", target: "sidebar", title: "Menu principal", body: "Aqui ficam os 13 módulos. Os marcados com F4, F5, F6 ainda estão em desenvolvimento e mostram o que vão fazer — não têm botões falsos." },
  { path: "/", target: "stats", title: "Números do dia", body: "Quantas contas estão monitoradas, quantas precisam de atenção, suas tarefas abertas no ClickUp e as ações aguardando sua aprovação." },
  { path: "/", target: "summary", title: "Resumo diário", body: "Todo dia útil às 08h00 o sistema coleta os dados de todas as contas, audita e escreve este resumo: o que aconteceu, com qual cliente, o que fazer e a urgência. A “Prioridade do dia” diz por onde começar.", tip: "“Ver análise detalhada” leva às evidências de cada item." },
  { path: "/", target: "run-routine", title: "Rodar a rotina agora", body: "Não quer esperar as 08h00? Este botão coleta, audita e gera um novo resumo na hora." },
  { path: "/", target: "search", title: "Busca global", body: "Procure qualquer cliente, campanha, tarefa ou diagnóstico digitando aqui e apertando Enter." },
  { path: "/", target: "bell", title: "Notificações", body: "Alertas críticos (campanha sem entrega, anúncio reprovado, pagamento, gasto anormal), tarefas novas e o resumo do dia chegam aqui. O mesmo problema não é avisado duas vezes." },
  { path: "/integracoes", target: "integrations", title: "1º passo real: Integrações", body: "Conecte ClickUp (token pk_…), Meta (token de usuário do sistema), Claude API e Google. Cada cartão explica onde pegar o token. Depois de conectar, use “Testar” para conferir.", tip: "Os tokens ficam criptografados e nunca são mostrados de volta." },
  { path: "/clientes", target: "new-client", title: "2º passo: cadastre os clientes", body: "Use o nome oficial e, principalmente, os APELIDOS que o pessoal escreve no ClickUp (ex.: “4x”, “rest 4x”). É assim que o sistema descobre de qual cliente é cada tarefa. Informe também a lista do ClickUp e a pasta do Drive/playbook." },
  { path: "/contas", target: "accounts", title: "3º passo: contas de anúncios", body: "Cada conta fica ligada a um cliente, com objetivo, orçamento mensal e meta (CPL, CPA ou ROAS). Sem meta cadastrada, o sistema não acusa “custo acima da meta”. Com a Meta conectada, aparece aqui a opção de importar contas.", tip: "Clique no nome de um cliente na tabela para ver gráficos e campanhas." },
  { path: "/auditoria", target: "audit-tabs", title: "Auditoria Inteligente", body: "Problemas abertos, aprovações pendentes e o que já foi resolvido. Os filtros à direita separam por urgência." },
  { path: "/auditoria", target: "finding", title: "Um diagnóstico", body: "Cada item mostra o cliente, o problema, o que fazer, o grau de confiança e — em “Ver evidências” — os números que justificam. Daqui você cria a tarefa no ClickUp (prazo automático) ou dispensa o alerta.", tip: "Problemas que deixam de acontecer são marcados como resolvidos sozinhos." },
  { path: "/auditoria?tab=aprovacoes", target: "audit-tabs", title: "Aprovações", body: "Ações que mexem em dinheiro (ex.: aumentar orçamento de uma campanha que está indo bem) nunca são executadas sozinhas. Aparecem aqui com justificativa, impacto e riscos, e você escolhe Aprovar, Rejeitar ou Editar." },
  { path: "/tarefas", target: "tasks", title: "Minhas Tarefas (ClickUp)", body: "Tudo que for atribuído a você no ClickUp aparece aqui com o cliente identificado. Se o título for ambíguo, o sistema pergunta. “Preparar contexto” lê descrição, comentários e anexos e procura o playbook do cliente." },
  { path: "/assistente", target: "assistant", title: "Assistente de Clientes", body: "Cliente perguntou “por que os leads estão caros?”. Escolha o cliente, cole a pergunta e receba uma resposta pronta para WhatsApp + uma análise interna — baseada só nos dados reais.", tip: "Precisa da Claude API conectada." },
  { path: "/configuracoes", target: "settings", title: "Configurações", body: "Horário da rotina, dias úteis, feriados, prazos das tarefas, limites dos alertas, lista padrão do ClickUp e webhook para receber alertas no Slack/WhatsApp via n8n. Aqui também se removem os dados de demonstração." },
  { path: "/historico", target: "history", title: "Histórico", body: "Tudo que o sistema fez, tudo que você fez e eventos externos (como tarefas atribuídas), com data e cliente." },
  { path: "/ajuda", target: "checklist", title: "Pronto! Seu checklist", body: "Esta página acompanha sua configuração e vai marcando cada etapa sozinha. Volte aqui sempre que quiser — e o tour pode ser refeito pelo botão “Tour” no topo." },
];

const KEY = "mo_tour_done_v1";

export function Tour() {
  const router = useRouter();
  const path = usePathname();
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const start = () => setI(0);
    window.addEventListener("mo:tour", start);
    try { if (!localStorage.getItem(KEY)) setTimeout(start, 600); } catch { /* sem storage */ }
    return () => window.removeEventListener("mo:tour", start);
  }, []);

  const step = i == null ? null : STEPS[i];
  const close = useCallback(() => { setI(null); try { localStorage.setItem(KEY, "1"); } catch { /* */ } }, []);
  const go = useCallback((n: number) => {
    if (n < 0) return;
    if (n >= STEPS.length) return close();
    setRect(null); setI(n);
    const target = STEPS[n].path;
    const cur = window.location.pathname + window.location.search;
    if (cur !== target) router.push(target);
  }, [router, close]);

  // Localiza o elemento alvo (espera a página carregar) e acompanha rolagem/redimensionamento.
  useLayoutEffect(() => {
    if (!step?.target) { setRect(null); return; }
    let el: Element | null = null; let tries = 0; let raf = 0;
    const find = () => {
      el = document.querySelector(`[data-tour="${step.target}"]`);
      if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => setRect(el!.getBoundingClientRect()), 350); }
      else if (tries++ < 30) raf = window.setTimeout(find, 100) as unknown as number;
      else setRect(null);
    };
    find();
    const upd = () => el && setRect(el.getBoundingClientRect());
    window.addEventListener("resize", upd); window.addEventListener("scroll", upd, true);
    return () => { clearTimeout(raf); window.removeEventListener("resize", upd); window.removeEventListener("scroll", upd, true); };
  }, [step, path]);

  useEffect(() => {
    if (i == null) return;
    const k = (e: KeyboardEvent) => { if (e.key === "ArrowRight") go(i + 1); if (e.key === "ArrowLeft") go(i - 1); if (e.key === "Escape") close(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [i, go, close]);

  if (i == null || !step) return null;
  const pad = 8;
  const hl = rect && { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
  // Posição do balão: abaixo do alvo se couber; senão acima; senão ao lado; sem alvo, centralizado.
  const W = 380;
  let pos: React.CSSProperties = { top: "50%", left: "50%", transform: "translate(-50%,-50%)" };
  if (hl) {
    const vw = window.innerWidth, vh = window.innerHeight, H = 360, M = 16;
    const clampTop = (t: number) => Math.min(Math.max(M, t), vh - H - M);
    const left = Math.min(Math.max(M, hl.left), vw - W - M);
    if (hl.top + hl.height + 12 + H < vh) pos = { top: hl.top + hl.height + 12, left };
    else if (hl.top - 12 - H > 0) pos = { top: hl.top - 12 - H, left };
    else if (hl.left + hl.width + 12 + W < vw) pos = { top: clampTop(hl.top), left: hl.left + hl.width + 12 };
    else if (hl.left - 12 - W > 0) pos = { top: clampTop(hl.top), left: hl.left - 12 - W };
    else pos = { bottom: 24, right: 24 };
  }

  return (
    <div className="fixed inset-0 z-[100]" aria-live="polite">
      {hl ? (
        <div className="absolute rounded-xl ring-2 ring-brand-500 transition-all duration-300 pointer-events-none"
          style={{ ...hl, boxShadow: "0 0 0 9999px rgba(15,23,42,0.55)" }} />
      ) : <div className="absolute inset-0 bg-black/70" />}
      <div className="absolute w-[380px] max-w-[calc(100vw-32px)] rounded-xl bg-surface shadow-pop border border-surface-line p-5" style={pos} role="dialog">
        <div className="flex items-start justify-between gap-3">
          <p className="flex items-center gap-2 text-xs font-semibold text-brand-700"><GraduationCap className="h-4 w-4" />Passo {i + 1} de {STEPS.length}</p>
          <button onClick={close} className="text-ink-mute hover:text-ink" aria-label="Fechar tour"><X className="h-4 w-4" /></button>
        </div>
        <h3 className="mt-2 text-[15px] font-semibold text-ink">{step.title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{step.body}</p>
        {step.tip && <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-700">💡 {step.tip}</p>}
        <div className="mt-4 h-1 w-full rounded-full bg-surface-alt"><div className="h-1 rounded-full bg-brand-500 transition-all" style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} /></div>
        <div className="mt-4 flex items-center justify-between">
          <button onClick={close} className="text-xs text-ink-mute hover:text-ink">Pular tour</button>
          <div className="flex gap-2">
            {i > 0 && <button onClick={() => go(i - 1)} className="btn-secondary py-1.5"><ArrowLeft className="h-4 w-4" />Voltar</button>}
            <button onClick={() => go(i + 1)} className="btn-primary py-1.5">{i === STEPS.length - 1 ? "Concluir" : "Próximo"}{i < STEPS.length - 1 && <ArrowRight className="h-4 w-4" />}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TourButton() {
  return (
    <button onClick={() => window.dispatchEvent(new Event("mo:tour"))} className="btn-ghost px-2.5 text-xs" title="Fazer o tour guiado">
      <GraduationCap className="h-4 w-4" />Tour
    </button>
  );
}
