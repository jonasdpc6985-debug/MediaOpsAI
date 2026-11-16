"use client";
import { useActionState } from "react";
import { Play, RefreshCw } from "lucide-react";
import { runRoutineNowAction, syncAccountsAction, syncClickupAction, type ActionState } from "@/app/actions";
import { Submit, Feedback } from "./forms";

function Btn({ action, label, pending, icon, hidden }: { action: (s: ActionState, fd: FormData) => Promise<ActionState>; label: string; pending: string; icon: React.ReactNode; hidden?: Record<string, string> }) {
  const [s, a] = useActionState(action, null);
  return (
    <form action={a} className="flex flex-col items-end">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Submit className="btn-secondary" pendingText={pending}>{icon}{label}</Submit>
      <div className="max-w-md text-right"><Feedback state={s} /></div>
    </form>
  );
}

export const RunRoutineButton = () => <Btn action={runRoutineNowAction} label="Executar rotina agora" pending="Analisando contas…" icon={<Play className="h-4 w-4" />} />;
export const SyncAccountsButton = ({ accountId }: { accountId?: string }) =>
  <Btn action={syncAccountsAction} label={accountId ? "Atualizar conta" : "Atualizar todas"} pending="Coletando dados…" icon={<RefreshCw className="h-4 w-4" />} hidden={accountId ? { accountId } : undefined} />;
export const SyncClickupButton = () => <Btn action={syncClickupAction} label="Sincronizar ClickUp" pending="Lendo tarefas…" icon={<RefreshCw className="h-4 w-4" />} />;
