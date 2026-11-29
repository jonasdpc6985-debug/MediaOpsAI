"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import {
  LayoutDashboard, Megaphone, ShieldCheck, ListChecks, Map, Palette, FileBarChart, Radar, MessageSquareText,
  Users, Plug, Settings, History, LifeBuoy,
} from "lucide-react";

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; phase?: number };

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: "Visão geral", items: [
    { href: "/", label: "Painel Geral", icon: LayoutDashboard },
    { href: "/contas", label: "Contas de Anúncios", icon: Megaphone },
    { href: "/clientes", label: "Clientes e Playbooks", icon: Users },
  ] },
  { label: "Inteligência", items: [
    { href: "/auditoria", label: "Auditoria IA", icon: ShieldCheck },
    { href: "/rastreamento", label: "Rastreamento", icon: Radar },
    { href: "/assistente", label: "Assistente de Clientes", icon: MessageSquareText },
  ] },
  { label: "Produção", items: [
    { href: "/planos", label: "Planos de Mídia", icon: Map, phase: 4 },
    { href: "/criativos", label: "Criativos e Copys", icon: Palette, phase: 4 },
    { href: "/relatorios", label: "Relatórios", icon: FileBarChart, phase: 5 },
  ] },
  { label: "Operação", items: [
    { href: "/tarefas", label: "Minhas Tarefas", icon: ListChecks },
    { href: "/integracoes", label: "Integrações", icon: Plug },
    { href: "/configuracoes", label: "Configurações", icon: Settings },
    { href: "/historico", label: "Histórico de Atividades", icon: History },
  ] },
];

export const NAV = NAV_GROUPS.flatMap((g) => g.items);

const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export function Logo() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="9" fill="#7444F0" />
      <path d="M8 22V10l8 7 8-7v12" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function NavLink({ n, active, badge }: { n: NavItem; active: boolean; badge?: number }) {
  const Icon = n.icon;
  return (
    <Link href={n.href} aria-current={active ? "page" : undefined} className={clsx(
      "flex min-h-[40px] items-center gap-3 rounded-[10px] px-3 text-sm font-medium transition-colors",
      active ? "bg-brand-50 text-white" : "text-ink-soft hover:bg-surface-alt hover:text-ink")}>
      <Icon className={clsx("h-[18px] w-[18px] shrink-0", active && "text-[#B79CFF]")} strokeWidth={1.8} />
      <span className="flex-1 truncate">{n.label}</span>
      {badge ? <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-50 px-1.5 text-[11px] font-bold text-red-600">{badge}</span> : null}
      {n.phase ? <span className="rounded-md bg-surface-alt px-1.5 py-0.5 text-[10px] font-semibold text-ink-mute">F{n.phase}</span> : null}
    </Link>
  );
}

export function Sidebar({ badges }: { badges: Record<string, number> }) {
  const path = usePathname();
  return (
    <aside data-tour="sidebar" className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[#1A2440] bg-surface-side lg:flex">
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-2">
        <Logo />
        <div className="leading-tight">
          <p className="font-display text-[17px] font-bold text-white">MediaOps AI</p>
          <p className="text-xs text-ink-mute">Central de Mídia Paga</p>
        </div>
      </div>
      <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-3.5 py-4 space-y-[18px]">
        {NAV_GROUPS.map((g) => (
          <div key={g.label} className="flex flex-col gap-0.5">
            <span className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#7D8BA8]">{g.label}</span>
            {g.items.map((n) => <NavLink key={n.href} n={n} active={isActive(path, n.href)} badge={badges[n.href]} />)}
          </div>
        ))}
      </nav>
      <div className="border-t border-[#1A2440] p-3.5">
        <NavLink n={{ href: "/ajuda", label: "Como usar", icon: LifeBuoy }} active={path.startsWith("/ajuda")} />
      </div>
    </aside>
  );
}

export function MobileNav() {
  const path = usePathname();
  return (
    <div className="lg:hidden overflow-x-auto border-b border-[#1A2440] bg-surface-side">
      <div className="flex gap-1 px-3 py-2">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={clsx("whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium", isActive(path, n.href) ? "bg-brand-50 text-white" : "text-ink-soft")}>{n.label}</Link>
        ))}
      </div>
    </div>
  );
}
