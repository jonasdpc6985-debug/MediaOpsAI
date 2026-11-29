import Link from "next/link";
import { and, eq, isNull, sql, desc } from "drizzle-orm";
import { Bell, Search, LogOut, Sparkles } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { Sidebar, MobileNav } from "@/components/sidebar";
import { Tour, TourButton } from "@/components/tour";
import { logoutAction, markNotificationsReadAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const db = await getDb();
  const [{ unread }] = await db.select({ unread: sql<number>`count(*)::int` }).from(schema.notifications)
    .where(and(eq(schema.notifications.userId, u.id), isNull(schema.notifications.readAt)));
  const [{ findings }] = await db.select({ findings: sql<number>`count(*)::int` }).from(schema.findings)
    .where(and(eq(schema.findings.userId, u.id), eq(schema.findings.status, "open"), sql`${schema.findings.severity} in ('critical','high')`));
  const [{ approvals }] = await db.select({ approvals: sql<number>`count(*)::int` }).from(schema.approvals)
    .where(and(eq(schema.approvals.userId, u.id), eq(schema.approvals.status, "pending")));
  const [{ tasks }] = await db.select({ tasks: sql<number>`count(*)::int` }).from(schema.clickupTasks)
    .where(and(eq(schema.clickupTasks.userId, u.id), eq(schema.clickupTasks.closed, false), eq(schema.clickupTasks.needsConfirmation, true)));
  const latest = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, u.id)).orderBy(desc(schema.notifications.createdAt)).limit(8);

  return (
    <div className="min-h-screen bg-surface-page">
      <Sidebar badges={{ "/auditoria": findings + approvals, "/tarefas": tasks }} />
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex min-h-[76px] flex-wrap items-center gap-3 border-b border-[#1A2440] glass px-6 py-4 lg:px-8">
          <form action="/busca" data-tour="search" className="relative flex-1 min-w-[220px] max-w-2xl">
            <label htmlFor="busca-global" className="sr-only">Buscar</label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-mute" strokeWidth={1.8} />
            <input id="busca-global" name="q" type="search" placeholder="Buscar cliente, tarefa, campanha, diagnóstico…" className="input min-h-[44px] pl-10 bg-surface" />
          </form>
          <TourButton />
          <details data-tour="bell" className="relative">
            <summary className="list-none cursor-pointer relative grid h-11 w-11 place-items-center rounded-xl border border-[#26345A] bg-surface-alt hover:bg-surface-hover" aria-label="Notificações">
              <Bell className="h-[18px] w-[18px] text-ink" strokeWidth={1.8} />
              {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-red-500 px-1 text-center text-[10px] font-semibold leading-[18px] text-white">{unread > 99 ? "99+" : unread}</span>}
            </summary>
            <div className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-32px)] card shadow-pop p-0 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-surface-line">
                <span className="text-sm font-semibold">Notificações</span>
                <form action={markNotificationsReadAction}>
                  <button className="text-xs link">Marcar como lidas</button>
                </form>
              </div>
              <ul className="max-h-96 overflow-y-auto divide-y divide-surface-line">
                {latest.length === 0 && <li className="px-4 py-6 text-sm text-ink-soft text-center">Sem notificações.</li>}
                {latest.map((n) => (
                  <li key={n.id} className={n.readAt ? "" : "bg-brand-50/60"}>
                    <Link href={n.link ?? "/"} className="block px-4 py-3 hover:bg-surface-alt">
                      <p className="text-sm font-medium text-ink line-clamp-1">{n.title}</p>
                      <p className="text-xs text-ink-soft line-clamp-2 whitespace-pre-line">{n.body}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </details>
          <Link href="/assistente" className="btn-primary min-h-[44px]"><Sparkles className="h-4 w-4" />Perguntar à IA</Link>
          <div className="flex items-center gap-3 pl-2 border-l border-surface-line">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-brand-100 text-[#D8CCFF] text-sm font-bold">{u.name.slice(0, 2).toUpperCase()}</div>
            <span className="hidden md:block text-sm font-semibold text-ink">{u.name}</span>
            <form action={logoutAction}><button className="btn-ghost px-2.5" title="Sair" aria-label="Sair"><LogOut className="h-4 w-4" /></button></form>
          </div>
        </header>
        <MobileNav />
        <main className="mx-auto max-w-[1400px] px-6 pt-7 pb-10 lg:px-8">{children}</main>
        <Tour />
      </div>
    </div>
  );
}
