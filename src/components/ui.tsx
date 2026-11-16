import clsx from "clsx";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="text-sm text-ink-soft mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, pad = true, ...rest }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean; "data-tour"?: string }) {
  return (
    <section className={clsx("card", className)} data-tour={rest["data-tour"]}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-surface-line">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {actions}
        </header>
      )}
      <div className={clsx(pad && "p-5")}>{children}</div>
    </section>
  );
}

const TONES = {
  gray: "bg-surface-alt text-ink-soft border-surface-line",
  blue: "bg-brand-50 text-brand-700 border-brand-100",
  green: "bg-emerald-50 text-emerald-700 border-emerald-100",
  amber: "bg-amber-50 text-amber-800 border-amber-100",
  red: "bg-red-50 text-red-700 border-red-100",
  violet: "bg-violet-50 text-violet-700 border-violet-100",
};
export type Tone = keyof typeof TONES;

export function Badge({ tone = "gray", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={clsx("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap", TONES[tone], className)}>{children}</span>;
}

const SEV: Record<string, [Tone, string]> = {
  critical: ["red", "Urgente"], high: ["amber", "Alta"], medium: ["blue", "Média"], low: ["gray", "Baixa"], opportunity: ["green", "Oportunidade"],
};
export function SeverityBadge({ s }: { s: string }) {
  const [tone, label] = SEV[s] ?? ["gray", s];
  return <Badge tone={tone}>{label}</Badge>;
}

export function DemoBadge() {
  return <Badge tone="violet" className="uppercase tracking-wide">Demonstração</Badge>;
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      {icon && <div className="mb-3 text-ink-mute">{icon}</div>}
      <p className="text-sm font-medium text-ink">{title}</p>
      {children && <div className="text-sm text-ink-soft mt-1 max-w-md">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "red" | "green" | "blue" }) {
  return (
    <div className="card px-5 py-4">
      <p className="text-xs font-medium text-ink-mute">{label}</p>
      <p className={clsx("mt-1 text-2xl font-semibold tracking-tight", tone === "red" ? "text-red-600" : tone === "green" ? "text-emerald-600" : tone === "blue" ? "text-brand-500" : "text-ink")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-soft">{hint}</p>}
    </div>
  );
}

export function StatusDot({ status }: { status: string }) {
  const c = status === "connected" ? "bg-emerald-500" : status === "error" ? "bg-red-500" : "bg-ink-mute/40";
  return <span className={clsx("inline-block h-2 w-2 rounded-full", c)} />;
}

export function fmtMoney(v: number | null | undefined, currency = "BRL") {
  if (v == null || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency, maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v);
}
export function fmtNum(v: number | null | undefined, d = 0) {
  if (v == null || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d }).format(v);
}
export function fmtDateTime(d: Date | string | null | undefined, tz = "America/Recife") {
  if (!d) return "—";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}
export function timeAgo(d: Date | string | null | undefined) {
  if (!d) return "nunca";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return `há ${Math.floor(s / 86400)} d`;
}
