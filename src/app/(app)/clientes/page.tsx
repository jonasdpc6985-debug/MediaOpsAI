import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { Plus, Users } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { Card, PageHeader, Badge, DemoBadge, Empty } from "@/components/ui";

export default async function Clients() {
  const u = await requireUser();
  const db = await getDb();
  const cs = await db.select({
    c: schema.clients,
    accounts: sql<number>`(select count(*)::int from ad_accounts a where a.client_id = ${schema.clients.id})`,
    issues: sql<number>`(select count(*)::int from findings f where f.client_id = ${schema.clients.id} and f.status = 'open' and f.severity in ('critical','high','medium'))`,
  }).from(schema.clients).where(eq(schema.clients.userId, u.id)).orderBy(schema.clients.name);
  return (
    <>
      <PageHeader title="Clientes e Playbooks" subtitle="Nomes oficiais e apelidos são usados para reconhecer o cliente nas tarefas do ClickUp." actions={<Link data-tour="new-client" href="/clientes/novo" className="btn-primary"><Plus className="h-4 w-4" />Novo cliente</Link>} />
      {cs.length === 0 ? <Card><Empty icon={<Users className="h-8 w-8" />} title="Nenhum cliente cadastrado"><Link href="/clientes/novo" className="link">Cadastre o primeiro cliente</Link>.</Empty></Card> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cs.map(({ c, accounts, issues }) => (
            <Link key={c.id} href={`/clientes/${c.id}`} className="card p-5 hover:border-brand-200 transition-colors">
              <div className="flex items-start justify-between gap-2"><p className="font-semibold">{c.name}</p>{c.isDemo && <DemoBadge />}</div>
              <p className="text-sm text-ink-soft mt-0.5">{c.niche ?? "Nicho não informado"}{c.region ? ` · ${c.region}` : ""}</p>
              {c.aliases.length > 0 && <p className="text-xs text-ink-mute mt-2 truncate">Apelidos: {c.aliases.join(", ")}</p>}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge>{accounts} conta(s)</Badge>
                {issues > 0 ? <Badge tone="red">{issues} problema(s)</Badge> : <Badge tone="green">sem alertas</Badge>}
                <Badge tone={c.playbookUrl || c.driveFolderUrl ? "blue" : "amber"}>{c.playbookUrl ? "playbook vinculado" : c.driveFolderUrl ? "pasta Drive" : "sem playbook"}</Badge>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
