"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import {
  LayoutDashboard, Megaphone, ShieldCheck, ListChecks, Map, Palette, FileBarChart, Radar, MessageSquareText,
  Users, Plug, Settings, History, LifeBuoy,
} from "lucide-react";

export const NAV = [
  { href: "/", label: "Visão Geral", icon: LayoutDashboard },
  { href: "/contas", label: "Contas de Anúncios", icon: Megaphone },
  { href: "/auditoria", label: "Auditoria Inteligente", icon: ShieldCheck },
  { href: "/tarefas", label: "Minhas Tarefas", icon: ListChecks },
  { href: "/planos", label: "Planos de Mídia", icon: Map, phase: 4 },
  { href: "/criativos", label: "Criativos e Copys", icon: Palette, phase: 4 },
  { href: "/relatorios", label: "Relatórios", icon: FileBarChart, phase: 5 },
  { href: "/rastreamento", label: "Rastreamento", icon: Radar },
  { href: "/assistente", label: "Assistente de Clientes", icon: MessageSquareText },
  { href: "/clientes", label: "Clientes e Playbooks", icon: Users },
  { href: "/integracoes", label: "Integrações", icon: Plug },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
  { href: "/historico", label: "Histórico de Atividades", icon: History },
];

export function Sidebar({ badges }: { badges: Record<string, number> }) {
  const path = usePathname();
  return (
    <aside data-tour="sidebar" className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-black/[0.06] glass lg:flex">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="grid h-8 w-8 place-items-center rounded-[10px] bg-gradient-to-br from-brand-500 to-brand-700 text-white text-sm font-bold shadow-sm">M</div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-ink">MediaOps AI</p>
          <p className="text-[11px] text-ink-mute">Central de Mídia Paga</p>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {NAV.map((n) => {
          const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
          const Icon = n.icon;
          return (
            <Link key={n.href} href={n.href} className={clsx(
              "group flex items-center gap-3 rounded-[10px] px-3 py-[7px] text-[13.5px] transition-colors",
              active ? "bg-black/[0.06] text-ink font-medium" : "text-ink-soft hover:bg-black/[0.04] hover:text-ink")}>
              <Icon className={clsx("h-[18px] w-[18px]", active ? "text-brand-500" : "text-ink-mute group-hover:text-ink-soft")} strokeWidth={1.75} />
              <span className="flex-1 truncate">{n.label}</span>
              {badges[n.href] ? <span className="rounded-full bg-brand-500 px-1.5 text-[10px] font-semibold text-white">{badges[n.href]}</span> : null}
              {n.phase ? <span className="text-[10px] text-ink-mute">F{n.phase}</span> : null}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-black/[0.06] p-3">
        <Link href="/ajuda" className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px]", path.startsWith("/ajuda") ? "bg-black/[0.06] text-ink font-medium" : "text-ink-soft hover:bg-black/[0.04]")}>
          <LifeBuoy className="h-[18px] w-[18px] text-ink-mute" strokeWidth={1.75} />Como usar
        </Link>
      </div>
    </aside>
  );
}

export function MobileNav() {
  const path = usePathname();
  return (
    <div className="lg:hidden overflow-x-auto border-b border-surface-line glass">
      <div className="flex gap-1 px-3 py-2">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={clsx("whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs", (n.href === "/" ? path === "/" : path.startsWith(n.href)) ? "bg-brand-50 text-brand-700" : "text-ink-soft")}>{n.label}</Link>
        ))}
      </div>
    </div>
  );
}
