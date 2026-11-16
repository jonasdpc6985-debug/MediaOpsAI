import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { Card, PageHeader, Badge, StatusDot, fmtDateTime } from "@/components/ui";
import { TokenForm, TestButton } from "@/components/integration-forms";
import { ConfirmSubmit } from "@/components/forms";
import { disconnectAction, setClickupTeamAction } from "@/app/actions";

const PLANNED = [
  ["Google Tag Manager API", "Fase 6 — Rastreamento"], ["Google Analytics Admin/Data API", "Fase 6"], ["Meta Conversions API", "Fase 6"],
  ["Google Sheets / Calendar", "Fase 8"], ["Kommo / HubSpot (CRM)", "Fase 8 — qualidade de leads"], ["n8n / Make", "Já possível via webhook de notificações"],
];

export default async function Integrations({ searchParams }: { searchParams: Promise<{ ok?: string; erro?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const rows = await db.select().from(schema.integrations).where(eq(schema.integrations.userId, u.id));
  const get = (p: string) => rows.find((r) => r.provider === p);
  const envOk = { google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), ads: !!process.env.GOOGLE_ADS_DEVELOPER_TOKEN, enc: !!process.env.ENCRYPTION_KEY, claudeEnv: !!process.env.ANTHROPIC_API_KEY };

  const Head = ({ p, title, desc }: { p: string; title: string; desc: string }) => {
    const r = get(p);
    const status = r?.status ?? (p === "anthropic" && envOk.claudeEnv ? "connected" : "disconnected");
    return (
      <div className="flex items-start justify-between gap-3">
        <div><p className="flex items-center gap-2 font-semibold"><StatusDot status={status} />{title}</p><p className="text-sm text-ink-soft mt-0.5">{desc}</p></div>
        <div className="flex items-center gap-2">
          <Badge tone={status === "connected" ? "green" : status === "error" ? "red" : "gray"}>{status === "connected" ? "Conectado" : status === "error" ? "Erro" : "Não conectado"}</Badge>
          {r && r.status !== "disconnected" && <><TestButton provider={p} /><form action={disconnectAction}><input type="hidden" name="provider" value={p} /><ConfirmSubmit className="btn-ghost py-1.5 text-xs" message={`Desconectar ${title}? O token salvo será apagado.`}>Desconectar</ConfirmSubmit></form></>}
        </div>
      </div>
    );
  };
  const Err = ({ p }: { p: string }) => { const r = get(p); return r?.lastError ? <p className="mt-3 text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{r.lastError}</p> : null; };
  const cu = get("clickup"); const cum = (cu?.meta ?? {}) as any;
  const g = get("google"); const gm = (g?.meta ?? {}) as any;
  const m = get("meta"); const mm = (m?.meta ?? {}) as any;

  return (
    <>
      <PageHeader title="Integrações" subtitle="Tokens são criptografados (AES-256-GCM) antes de irem ao banco. Nada é exibido de volta." />
      {sp.ok && <p className="mb-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2">Integração {sp.ok} conectada.</p>}
      {sp.erro && <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{sp.erro}</p>}
      {!envOk.enc && <p className="mb-4 text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">ENCRYPTION_KEY não configurada — nenhuma integração pode ser salva. Veja o README.</p>}
      <div data-tour="integrations" className="grid gap-6 xl:grid-cols-2">
        <Card>
          <Head p="meta" title="Meta Marketing API" desc="Leitura de métricas, status, reprovações e pagamentos; alterações só com aprovação." />
          {m?.status === "connected" ? <p className="mt-3 text-sm text-ink-soft">Conectado como <b>{mm.name}</b> · {mm.accounts} conta(s) acessíveis · testado {fmtDateTime(m.lastTestedAt, st.timezone)}</p>
            : <div className="mt-4"><TokenForm provider="meta" field="token" label="Token de acesso (Usuário do sistema — recomendado)" placeholder="EAA…"
              help={<>Business Manager → Configurações do negócio → Usuários do sistema → Gerar token com <code>ads_read</code> (e <code>ads_management</code> para executar ações aprovadas). Tokens de usuário do sistema não expiram em 60 dias.</>} /></div>}
          <Err p="meta" />
        </Card>
        <Card>
          <Head p="google" title="Google Ads + Google Drive" desc="OAuth com escopos mínimos: adwords e drive.readonly." />
          {g?.status === "connected" ? (
            <p className="mt-3 text-sm text-ink-soft">{(gm.accessibleCustomers ?? []).length} conta(s) Google Ads acessíveis{gm.adsError ? " (Ads com erro — veja abaixo)" : ""}. Drive habilitado para busca de playbooks.</p>
          ) : (
            <div className="mt-4 space-y-2">
              {!envOk.google && <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no .env (Google Cloud → APIs → Credenciais → ID do cliente OAuth, tipo “Aplicativo da Web”, redirect <code>{process.env.APP_URL}/api/oauth/google/callback</code>).</p>}
              {!envOk.ads && <p className="text-sm text-amber-800 bg-amber-50 rounded-lg px-3 py-2">Defina GOOGLE_ADS_DEVELOPER_TOKEN (Google Ads → Ferramentas → Central de API) para coletar métricas.</p>}
              <a href="/api/oauth/google/start" className={`btn-primary ${envOk.google ? "" : "pointer-events-none opacity-50"}`}>Conectar com Google</a>
            </div>
          )}
          <Err p="google" />
        </Card>
        <Card>
          <Head p="clickup" title="ClickUp" desc="Lê tarefas atribuídas ao seu ID, cria tarefas para você e busca playbooks em listas e Docs." />
          {cu?.status === "connected" || cu?.status === "error" ? (
            <div className="mt-3 space-y-3 text-sm">
              <p className="text-ink-soft">Usuário: <b>{cum.username}</b> (ID {cum.cuUserId}) · última leitura {fmtDateTime(cum.lastPollAt, st.timezone)}</p>
              <form action={setClickupTeamAction} className="flex items-center gap-2"><label className="text-ink-soft">Workspace</label>
                <select name="teamId" defaultValue={cum.teamId ?? ""} className="input w-auto py-1.5">{(cum.teams ?? []).map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                <button className="btn-secondary py-1.5">Salvar</button></form>
              <p className="text-xs text-ink-mute">{cum.webhookId ? "Webhook ativo: novas tarefas chegam em segundos." : cum.webhookError ? `Webhook não criado (${cum.webhookError}); usando consulta a cada ${st.clickupPollMin} min.` : `Sem webhook (APP_URL não é https público); usando consulta a cada ${st.clickupPollMin} min.`}</p>
            </div>
          ) : <div className="mt-4"><TokenForm provider="clickup" field="token" label="Token pessoal da API" placeholder="pk_…" help="ClickUp → Avatar → Settings → Apps → API Token. O responsável das tarefas será sempre o ID deste usuário." /></div>}
          <Err p="clickup" />
        </Card>
        <Card>
          <Head p="anthropic" title="Claude API" desc="Leitura de tarefas e assistente de clientes. Recebe apenas os dados do cliente consultado." />
          {get("anthropic")?.status !== "connected" && (envOk.claudeEnv ? <p className="mt-3 text-sm text-ink-soft">Usando ANTHROPIC_API_KEY do servidor. Modelo: {process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5"}.</p>
            : <div className="mt-4"><TokenForm provider="anthropic" field="apiKey" label="Chave da API" placeholder="sk-ant-…" help="console.anthropic.com → API Keys." /></div>)}
          <Err p="anthropic" />
        </Card>
      </div>
      <Card className="mt-6" title="Próximas integrações (ainda não implementadas)">
        <ul className="grid gap-2 sm:grid-cols-2 text-sm">{PLANNED.map(([n, f]) => <li key={n} className="flex justify-between rounded-lg bg-surface-alt px-3 py-2"><span>{n}</span><span className="text-xs text-ink-mute">{f}</span></li>)}</ul>
      </Card>
    </>
  );
}
