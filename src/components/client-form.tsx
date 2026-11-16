"use client";
import { useActionState } from "react";
import { saveClientAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";
import type { Client } from "@/db/schema";

export function ClientForm({ c }: { c?: Partial<Client> }) {
  const [s, a] = useActionState(saveClientAction, null);
  const f = (k: keyof Client, label: string, opts: { ph?: string; span?: boolean; area?: boolean } = {}) => {
    const v = c?.[k];
    const val = Array.isArray(v) ? v.join(", ") : (v as string | null | undefined) ?? "";
    return (
      <div className={opts.span ? "md:col-span-2" : ""}>
        <label className="label">{label}</label>
        {opts.area ? <textarea name={k} defaultValue={val} placeholder={opts.ph} rows={3} className="input" /> : <input name={k} defaultValue={val} placeholder={opts.ph} className="input" />}
      </div>
    );
  };
  return (
    <form action={a} className="grid gap-4 md:grid-cols-2">
      {c?.id && <input type="hidden" name="id" value={c.id} />}
      {f("name", "Nome oficial *", { ph: "Restaurante 4X" })}
      {f("aliases", "Apelidos e variações (separe por vírgula)", { ph: "4x, rest 4x, restaurante quatro x" })}
      {f("niche", "Nicho")}
      {f("region", "Região de atendimento")}
      {f("products", "Produtos e serviços", { span: true, area: true })}
      {f("website", "Site", { ph: "https://" })}
      {f("landingPages", "Landing pages (separe por vírgula)")}
      {f("instagram", "Instagram")}
      {f("facebook", "Facebook")}
      {f("driveFolderUrl", "Pasta do Google Drive", { ph: "https://drive.google.com/drive/folders/…" })}
      {f("playbookUrl", "Link do playbook (se já souber)")}
      {f("clickupListId", "ID da lista do cliente no ClickUp", { ph: "onde as tarefas automáticas serão criadas" })}
      {f("owner", "Responsável")}
      {f("notes", "Observações", { span: true, area: true })}
      <div className="md:col-span-2 flex items-center gap-3"><Submit>{c?.id ? "Salvar alterações" : "Cadastrar cliente"}</Submit><Feedback state={s} /></div>
    </form>
  );
}
