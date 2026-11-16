"use client";
import { useActionState, useRef, useState } from "react";
import { createTaskFromFindingAction, decideApprovalAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";

export function CreateTaskForm({ id, disabled, existingUrl }: { id: string; disabled?: string; existingUrl?: string | null }) {
  const [s, a] = useActionState(createTaskFromFindingAction, null);
  const [custom, setCustom] = useState(false);
  if (disabled) return <p className="text-xs text-ink-mute">{disabled}</p>;
  return (
    <form action={a} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      {custom && <input type="date" name="dueDate" className="input w-auto py-1.5" required />}
      <Submit className="btn-secondary py-1.5" pendingText="Criando…">{existingUrl ? "Atualizar tarefa no ClickUp" : "Criar tarefa no ClickUp"}</Submit>
      <button type="button" onClick={() => setCustom(!custom)} className="text-xs link">{custom ? "usar prazo automático" : "definir prazo"}</button>
      <div className="w-full"><Feedback state={s} /></div>
    </form>
  );
}

export function ApprovalForm({ id, budget }: { id: string; budget?: number | null }) {
  const [s, a] = useActionState(decideApprovalAction, null);
  const [edit, setEdit] = useState(false);
  const decision = useRef<HTMLInputElement>(null);
  return (
    <form action={a} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input ref={decision} type="hidden" name="decision" defaultValue="" />
      {edit && budget != null && (<label className="text-xs text-ink-soft flex items-center gap-1">Novo orçamento diário (R$)<input name="toDailyBudget" defaultValue={budget} inputMode="decimal" className="input w-28 py-1.5" /></label>)}
      <button onClick={() => { decision.current!.value = "approve"; }} className="btn-primary py-1.5">Aprovar</button>
      <button onClick={() => { decision.current!.value = "reject"; }} className="btn-secondary py-1.5">Rejeitar</button>
      {budget != null && <button type="button" className="btn-ghost py-1.5" onClick={() => setEdit(!edit)}>Editar</button>}
      <div className="w-full"><Feedback state={s} /></div>
    </form>
  );
}
