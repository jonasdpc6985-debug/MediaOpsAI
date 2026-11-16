"use client";
import { useActionState } from "react";
import { loginAction, setupAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";

export function LoginForm() {
  const [s, a] = useActionState(loginAction, null);
  return (
    <form action={a} className="space-y-4">
      <div><label className="label">E-mail</label><input name="email" type="email" required className="input" autoComplete="email" /></div>
      <div><label className="label">Senha</label><input name="password" type="password" required className="input" autoComplete="current-password" /></div>
      <Submit className="btn-primary w-full">Entrar</Submit>
      <Feedback state={s} />
    </form>
  );
}

export function SetupForm() {
  const [s, a] = useActionState(setupAction, null);
  return (
    <form action={a} className="space-y-4">
      <div><label className="label">Seu nome</label><input name="name" required className="input" /></div>
      <div><label className="label">E-mail</label><input name="email" type="email" required className="input" /></div>
      <div><label className="label">Senha (mínimo 10 caracteres)</label><input name="password" type="password" minLength={10} required className="input" autoComplete="new-password" /></div>
      <Submit className="btn-primary w-full">Criar acesso</Submit>
      <Feedback state={s} />
    </form>
  );
}
