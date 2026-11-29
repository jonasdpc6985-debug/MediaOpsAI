import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ownerId, requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { Badge, Card, PageHeader, fmtDateTime } from "@/components/ui";
import { ActionForm, ConfirmSubmit } from "@/components/forms";
import { SettingsForm } from "@/components/settings-form";
import { seedDemoAction, removeDemoAction, inviteUserAction, removeUserAction, changePasswordAction } from "@/app/actions";

export default async function SettingsPage() {
  const u = await requireUser();
  const s = await getSettings(u.id);
  const db = await getDb();
  const [{ demo }] = await db.select({ demo: sql<number>`count(*)::int` }).from(schema.clients).where(and(eq(schema.clients.userId, u.id), eq(schema.clients.isDemo, true)));
  const isOwner = (await ownerId()) === u.id;
  const people = isOwner ? await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, createdAt: schema.users.createdAt }).from(schema.users).orderBy(asc(schema.users.createdAt)) : [];
  return (
    <>
      <PageHeader title="Configurações" />
      <Card data-tour="settings"><SettingsForm s={s} /></Card>
      <Card className="mt-6" title="Dados de demonstração">
        <p className="text-sm text-ink-soft">{demo ? `${demo} cliente(s) fictício(s) carregado(s), marcados como DEMONSTRAÇÃO.` : "Nenhum dado de demonstração carregado."}</p>
        <div className="mt-3 flex gap-2">
          <form action={seedDemoAction}><button className="btn-secondary">{demo ? "Recarregar demonstração" : "Carregar demonstração"}</button></form>
          {demo > 0 && <form action={removeDemoAction}><button className="btn-danger">Remover dados de demonstração</button></form>}
        </div>
      </Card>
      {isOwner && (
        <Card className="mt-6" title="Usuários" actions={<span className="text-xs text-ink-mute">{people.length} acesso(s)</span>}>
          <p className="text-sm text-ink-soft">Cada pessoa convidada entra num espaço próprio e vazio: não vê seus clientes, contas, integrações nem tarefas. Para testar, ela pode carregar os dados de demonstração em Configurações.</p>
          <ul className="mt-4 divide-y divide-surface-line rounded-xl border border-surface-line">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{p.name} {p.id === u.id && <Badge tone="violet">você · dono</Badge>}</p>
                  <p className="text-xs text-ink-mute">{p.email} · criado em {fmtDateTime(p.createdAt, s.timezone)}</p>
                </div>
                {p.id !== u.id && (
                  <form action={removeUserAction}>
                    <input type="hidden" name="id" value={p.id} />
                    <ConfirmSubmit message={`Remover o acesso de ${p.email}? Todos os dados dessa pessoa no sistema serão apagados e isso não pode ser desfeito.`} className="btn-danger min-h-[32px] px-3 text-[13px]">Remover acesso</ConfirmSubmit>
                  </form>
                )}
              </li>
            ))}
          </ul>
          <h3 className="mt-6 font-display text-base font-semibold text-ink">Convidar pessoa</h3>
          <ActionForm action={inviteUserAction} submit="Criar acesso" pendingText="Criando…" className="mt-3">
            <div className="grid gap-3 md:grid-cols-3">
              <div><label className="label" htmlFor="inv-name">Nome</label><input id="inv-name" name="name" required className="input" placeholder="Ana Souza" /></div>
              <div><label className="label" htmlFor="inv-email">E-mail</label><input id="inv-email" name="email" type="email" required className="input" placeholder="ana@exemplo.com" /></div>
              <div><label className="label" htmlFor="inv-pass">Senha provisória (mín. 10 caracteres)</label><input id="inv-pass" name="password" type="text" minLength={10} required autoComplete="off" className="input" /></div>
            </div>
            <p className="mt-2 text-xs text-ink-mute">Combine com a pessoa trocar a senha no primeiro acesso, em Configurações → Minha senha.</p>
          </ActionForm>
        </Card>
      )}
      <Card className="mt-6" title="Minha senha">
        <ActionForm action={changePasswordAction} submit="Alterar senha" pendingText="Salvando…">
          <div className="grid gap-3 md:grid-cols-3">
            <div><label className="label" htmlFor="pw-cur">Senha atual</label><input id="pw-cur" name="current" type="password" required autoComplete="current-password" className="input" /></div>
            <div><label className="label" htmlFor="pw-new">Nova senha (mín. 10 caracteres)</label><input id="pw-new" name="next" type="password" minLength={10} required autoComplete="new-password" className="input" /></div>
            <div><label className="label" htmlFor="pw-conf">Confirmar nova senha</label><input id="pw-conf" name="confirm" type="password" minLength={10} required autoComplete="new-password" className="input" /></div>
          </div>
        </ActionForm>
      </Card>
      <Card className="mt-6" title="Agente desktop">
        <p className="text-sm text-ink-soft">Permissões do agente desktop serão configuradas aqui na Fase 7. Ainda não há agente instalado, portanto nenhuma ação é executada no seu computador.</p>
      </Card>
    </>
  );
}
