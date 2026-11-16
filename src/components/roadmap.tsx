import Link from "next/link";
import { Card, PageHeader, Badge } from "./ui";

/** Página honesta para módulos ainda não implementados: sem botões decorativos. */
export function Roadmap({ title, phase, intro, items, ready }: { title: string; phase: number; intro: string; items: string[]; ready?: { label: string; href: string }[] }) {
  return (
    <>
      <PageHeader title={title} subtitle={<span className="inline-flex items-center gap-2"><Badge tone="amber">Fase {phase} — em desenvolvimento</Badge>{intro}</span>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="O que este módulo vai fazer">
          <ul className="space-y-2 text-sm">{items.map((i) => <li key={i} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />{i}</li>)}</ul>
        </Card>
        <Card title="Já disponível e relacionado">
          {ready?.length ? <ul className="space-y-2 text-sm">{ready.map((r) => <li key={r.href}><Link className="link" href={r.href}>{r.label}</Link></li>)}</ul> : <p className="text-sm text-ink-soft">—</p>}
          <p className="mt-4 text-xs text-ink-mute">Este módulo ainda não executa nenhuma ação. Nada aqui é simulado.</p>
        </Card>
      </div>
    </>
  );
}
