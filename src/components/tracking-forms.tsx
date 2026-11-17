"use client";
import { useActionState } from "react";
import { RefreshCw, Download, Plus } from "lucide-react";
import { addTrackedPageAction, checkTrackedPageAction, importTrackedPagesAction, type ActionState } from "@/app/actions";
import { Submit, Feedback } from "./forms";

function Btn({ action, label, pending, icon, hidden, className = "btn-secondary" }: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>; label: string; pending: string; icon: React.ReactNode; hidden?: Record<string, string>; className?: string;
}) {
  const [s, a] = useActionState(action, null);
  return (
    <form action={a} className="flex flex-col items-end">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Submit className={className} pendingText={pending}>{icon}{label}</Submit>
      <div className="max-w-md text-right"><Feedback state={s} /></div>
    </form>
  );
}

export const CheckAllButton = () => <Btn action={checkTrackedPageAction} label="Verificar todas" pending="Verificando páginas…" icon={<RefreshCw className="h-4 w-4" />} className="btn-primary" />;
export const CheckPageButton = ({ pageId, compact }: { pageId: string; compact?: boolean }) =>
  <Btn action={checkTrackedPageAction} label={compact ? "" : "Verificar agora"} pending={compact ? "" : "Verificando…"} icon={<RefreshCw className="h-4 w-4" />} hidden={{ pageId }} className={compact ? "btn-ghost px-2" : "btn-secondary"} />;
export const ImportPagesButton = () => <Btn action={importTrackedPagesAction as any} label="Importar dos clientes" pending="Importando…" icon={<Download className="h-4 w-4" />} />;

export function AddPageForm({ clients }: { clients: { id: string; name: string }[] }) {
  const [s, a] = useActionState(addTrackedPageAction, null);
  return (
    <form action={a} className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block"><span className="label">Cliente</span>
          <select name="clientId" className="input" required>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className="block"><span className="label">Tipo</span>
          <select name="kind" className="input" defaultValue="lp"><option value="lp">Landing page (recebe tráfego pago)</option><option value="site">Site institucional</option></select></label>
        <label className="block md:col-span-2"><span className="label">URL</span>
          <input name="url" className="input" placeholder="https://cliente.com.br/lp-diagnostico" required /></label>
        <label className="block md:col-span-2"><span className="label">Nome (opcional)</span>
          <input name="label" className="input" placeholder="LP Diagnóstico — campanha de leads" /></label>
      </div>
      <details className="rounded-lg border border-surface-line px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-ink">IDs esperados (opcional) — para acusar pixel ou tag errada</summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <label className="block"><span className="label">Pixel(s) da Meta</span><input name="metaPixelIds" className="input" placeholder="123456789012345" /></label>
          <label className="block"><span className="label">GA4</span><input name="ga4Ids" className="input" placeholder="G-XXXXXXXXXX" /></label>
          <label className="block"><span className="label">Google Ads</span><input name="googleAdsIds" className="input" placeholder="AW-123456789" /></label>
          <label className="block"><span className="label">GTM</span><input name="gtmIds" className="input" placeholder="GTM-XXXXXXX" /></label>
        </div>
        <p className="mt-2 text-xs text-ink-mute">Sem IDs esperados, o sistema compara o pixel da página com os pixels das contas Meta do cliente (quando a Meta está conectada).</p>
      </details>
      <div className="flex items-center gap-3"><Submit pendingText="Adicionando e verificando…"><Plus className="h-4 w-4" />Adicionar e verificar</Submit></div>
      <Feedback state={s} />
    </form>
  );
}
