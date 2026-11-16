"use client";
import { useActionState } from "react";
import { buildContextAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";

export function BuildContextButton({ taskId, again }: { taskId: string; again?: boolean }) {
  const [s, a] = useActionState(buildContextAction, null);
  return (
    <form action={a} className="inline-flex flex-col">
      <input type="hidden" name="taskId" value={taskId} />
      <Submit className="btn-secondary py-1.5" pendingText="Lendo tarefa, comentários e playbooks…">{again ? "Atualizar contexto" : "Preparar contexto"}</Submit>
      <Feedback state={s} />
    </form>
  );
}
