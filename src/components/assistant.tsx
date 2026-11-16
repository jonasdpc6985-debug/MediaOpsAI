"use client";
import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { Copy, Check } from "lucide-react";
import { askAssistantAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";

export function Assistant({ clients, aiReady }: { clients: { id: string; name: string; isDemo: boolean }[]; aiReady: boolean }) {
  const [s, a] = useActionState(askAssistantAction, null);
  const [copied, setCopied] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const modeRef = useRef<HTMLInputElement>(null);
  const prevRef = useRef<HTMLInputElement>(null);
  const r = s?.data as { clientReply: string; internalAnalysis: string; clientId: string } | undefined;
  const rerun = (mode: string) => { if (!formRef.current || !r) return; modeRef.current!.value = mode; prevRef.current!.value = r.clientReply; formRef.current.requestSubmit(); };
  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <form ref={formRef} action={a} data-tour="assistant" className="card p-5 xl:col-span-2 space-y-4 h-fit">
        <input ref={modeRef} type="hidden" name="mode" defaultValue="default" />
        <input ref={prevRef} type="hidden" name="previous" defaultValue="" />
        <div><label className="label">1. Cliente</label><select name="clientId" className="input" required defaultValue="">
          <option value="">Selecione…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isDemo ? " (demonstração)" : ""}</option>)}</select></div>
        <div><label className="label">2. Dúvida recebida</label><textarea name="question" rows={5} className="input" required placeholder="Ex.: Por que tivemos menos leads esta semana?" onChange={() => { if (modeRef.current) modeRef.current.value = "default"; if (prevRef.current) prevRef.current.value = ""; }} /></div>
        {!aiReady && <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Conecte a Claude API em Integrações para usar o assistente.</p>}
        <Submit pendingText="Consultando dados e redigindo…">Gerar resposta</Submit>
        <Feedback state={s?.error ? s : null} />
        <p className="text-xs text-ink-mute">A IA recebe somente métricas, alertas e histórico deste cliente. Se faltar dado, a resposta diz isso.</p>
      </form>
      <div className="xl:col-span-3 space-y-6">
        {!r ? <div className="card p-10 text-center text-sm text-ink-soft">A resposta aparecerá aqui, em duas versões: para o cliente e análise interna.</div> : (
          <>
            <section className="card">
              <header className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-surface-line"><h2 className="text-sm font-semibold">Resposta para o cliente</h2>
                <button className="btn-secondary py-1.5" onClick={() => { navigator.clipboard.writeText(r.clientReply); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copiado" : "Copiar resposta"}</button></header>
              <p className="p-5 text-[15px] leading-relaxed whitespace-pre-wrap">{r.clientReply}</p>
              <div className="flex flex-wrap gap-2 px-5 pb-5">
                <button className="btn-ghost py-1.5 border border-surface-line" onClick={() => rerun("shorter")}>Resumir</button>
                <button className="btn-ghost py-1.5 border border-surface-line" onClick={() => rerun("deeper")}>Aprofundar explicação</button>
                <button className="btn-ghost py-1.5 border border-surface-line" onClick={() => rerun("formal")}>Tornar mais formal</button>
                <Link className="btn-ghost py-1.5 border border-surface-line" href={`/auditoria?client=${r.clientId}`}>Criar tarefa de otimização</Link>
                <Link className="btn-ghost py-1.5 border border-surface-line" href={`/clientes/${r.clientId}`}>Consultar dados relacionados</Link>
              </div>
            </section>
            <section className="card"><header className="px-5 pt-4 pb-3 border-b border-surface-line"><h2 className="text-sm font-semibold">Análise interna</h2></header>
              <div className="p-5 text-sm leading-relaxed whitespace-pre-wrap">{r.internalAnalysis}</div></section>
          </>
        )}
      </div>
    </div>
  );
}
