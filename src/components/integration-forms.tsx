"use client";
import { useActionState } from "react";
import { connectMetaAction, connectClickupAction, connectAnthropicAction, testIntegrationAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";

const MAP = { meta: connectMetaAction, clickup: connectClickupAction, anthropic: connectAnthropicAction } as const;

export function TokenForm({ provider, field, label, placeholder, help }: { provider: keyof typeof MAP; field: string; label: string; placeholder?: string; help?: React.ReactNode }) {
  const [s, a] = useActionState(MAP[provider], null);
  return (
    <form action={a} className="space-y-2">
      <label className="label">{label}</label>
      <div className="flex gap-2"><input name={field} type="password" autoComplete="off" placeholder={placeholder} className="input" required /><Submit pendingText="Validando…">Conectar</Submit></div>
      {help && <p className="text-xs text-ink-mute">{help}</p>}
      <Feedback state={s} />
    </form>
  );
}

export function TestButton({ provider }: { provider: string }) {
  const [s, a] = useActionState(testIntegrationAction, null);
  return (
    <form action={a} className="inline-flex flex-col"><input type="hidden" name="provider" value={provider} /><Submit className="btn-secondary py-1.5" pendingText="Testando…">Testar</Submit><Feedback state={s} /></form>
  );
}
