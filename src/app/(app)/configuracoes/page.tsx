import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { Card, PageHeader } from "@/components/ui";
import { SettingsForm } from "@/components/settings-form";
import { seedDemoAction, removeDemoAction } from "@/app/actions";

export default async function SettingsPage() {
  const u = await requireUser();
  const s = await getSettings(u.id);
  const db = await getDb();
  const [{ demo }] = await db.select({ demo: sql<number>`count(*)::int` }).from(schema.clients).where(and(eq(schema.clients.userId, u.id), eq(schema.clients.isDemo, true)));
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
      <Card className="mt-6" title="Agente desktop">
        <p className="text-sm text-ink-soft">Permissões do agente desktop serão configuradas aqui na Fase 7. Ainda não há agente instalado, portanto nenhuma ação é executada no seu computador.</p>
      </Card>
    </>
  );
}
