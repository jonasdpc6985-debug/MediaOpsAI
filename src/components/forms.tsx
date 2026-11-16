"use client";
import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import clsx from "clsx";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import type { ActionState } from "@/app/actions";

export function Submit({ children, className = "btn-primary", pendingText }: { children: ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending && <Loader2 className="h-4 w-4 animate-spin" />}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

export function Feedback({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) return <p className="flex items-start gap-1.5 text-sm text-red-600 mt-2"><AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />{state.error}</p>;
  if (state.message) return (
    <p className="flex items-start gap-1.5 text-sm text-emerald-700 mt-2"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />{state.message}
      {state.data?.url && <a className="link ml-1" href={state.data.url} target="_blank">abrir</a>}</p>
  );
  return null;
}

/** Formulário com server action, estado de carregamento e mensagem de retorno. */
export function ActionForm({ action, children, className, submit, submitClass, pendingText, inline }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>; children?: ReactNode; className?: string;
  submit: ReactNode; submitClass?: string; pendingText?: string; inline?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={clsx(className)}>
      {children}
      <div className={clsx(inline ? "inline-flex" : "mt-4 flex items-center gap-3")}><Submit className={submitClass} pendingText={pendingText}>{submit}</Submit></div>
      <Feedback state={state} />
    </form>
  );
}

export function ConfirmSubmit({ message, children, className = "btn-danger" }: { message: string; children: ReactNode; className?: string }) {
  return <button className={className} onClick={(e) => { if (!window.confirm(message)) e.preventDefault(); }}>{children}</button>;
}
