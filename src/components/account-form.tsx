"use client";
import { useActionState } from "react";
import { saveAccountAction, importMetaAccountsAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";

type C = { id: string; name: string };
type A = { id?: string; clientId?: string; platform?: string; externalId?: string; name?: string; objective?: string; monthlyBudget?: number | null; goalType?: string | null; goalValue?: number | null; region?: string | null; product?: string | null; owner?: string | null };

export function AccountForm({ clients, initial }: { clients: C[]; initial?: A }) {
  const [s, a] = useActionState(saveAccountAction, null);
  const i = initial ?? {};
  return (
    <form action={a} className="grid gap-4 md:grid-cols-3">
      {i.id && <input type="hidden" name="id" value={i.id} />}
      <div><label className="label">Cliente *</label>
        <select name="clientId" defaultValue={i.clientId ?? ""} className="input" required><option value="">Selecione…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div><label className="label">Plataforma *</label>
        <select name="platform" defaultValue={i.platform ?? "meta"} className="input"><option value="meta">Meta Ads</option><option value="google">Google Ads</option></select></div>
      <div><label className="label">ID da conta * <span className="text-ink-mute">(act_… ou 123-456-7890)</span></label><input name="externalId" defaultValue={i.externalId} className="input" required /></div>
      <div><label className="label">Nome da conta *</label><input name="name" defaultValue={i.name} className="input" required /></div>
      <div><label className="label">Objetivo principal</label>
        <select name="objective" defaultValue={i.objective ?? "leads"} className="input"><option value="leads">Leads</option><option value="sales">Vendas</option><option value="traffic">Tráfego</option><option value="awareness">Alcance/Reconhecimento</option></select></div>
      <div><label className="label">Orçamento mensal (R$)</label><input name="monthlyBudget" inputMode="decimal" defaultValue={i.monthlyBudget ?? ""} className="input" /></div>
      <div><label className="label">Tipo de meta</label>
        <select name="goalType" defaultValue={i.goalType ?? ""} className="input"><option value="">Sem meta cadastrada</option><option value="CPL">CPL</option><option value="CPA">CPA</option><option value="ROAS">ROAS</option></select></div>
      <div><label className="label">Valor da meta</label><input name="goalValue" inputMode="decimal" defaultValue={i.goalValue ?? ""} className="input" /></div>
      <div><label className="label">Região de atendimento</label><input name="region" defaultValue={i.region ?? ""} className="input" /></div>
      <div><label className="label">Produto/serviço anunciado</label><input name="product" defaultValue={i.product ?? ""} className="input" /></div>
      <div><label className="label">Responsável</label><input name="owner" defaultValue={i.owner ?? ""} className="input" /></div>
      <div className="md:col-span-3 flex items-center gap-3"><Submit>{i.id ? "Salvar alterações" : "Adicionar conta"}</Submit><Feedback state={s} /></div>
    </form>
  );
}

export function MetaImportForm({ clients, accounts }: { clients: C[]; accounts: { account_id: string; name: string; already: boolean }[] }) {
  const [s, a] = useActionState(importMetaAccountsAction, null);
  return (
    <form action={a}>
      <div className="max-w-sm"><label className="label">Vincular ao cliente</label>
        <select name="clientId" className="input" required><option value="">Selecione…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div className="mt-3 max-h-64 overflow-y-auto rounded-lg border border-surface-line divide-y divide-surface-line">
        {accounts.map((x) => (
          <label key={x.account_id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <input type="checkbox" name="accountIds" value={x.account_id} disabled={x.already} />
            <span className="flex-1">{x.name}</span><span className="text-xs text-ink-mute">act_{x.account_id}{x.already ? " · já cadastrada" : ""}</span>
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3"><Submit className="btn-secondary">Importar selecionadas</Submit><Feedback state={s} /></div>
    </form>
  );
}
