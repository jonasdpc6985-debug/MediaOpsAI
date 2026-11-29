import clsx from "clsx";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight font-semibold text-white">{title}</h1>
        {subtitle && <div className="text-[15px] text-ink-soft mt-2">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, pad = true, ...rest }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean; "data-tour"?: string }) {
  return (
    <section className={clsx("card", className)} data-tour={rest["data-tour"]}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-[18px] pb-3.5">
          <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
          {actions}
        </header>
      )}
      <div className={clsx(pad && (title || actions ? "px-5 pb-5" : "p-5"))}>{children}</div>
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
  return <span className={clsx("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", TONES[tone], className)}>{children}</span>;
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
    <div className="card flex flex-col gap-2.5 px-[18px] pt-[18px] pb-3.5">
      <p className="text-[13px] font-medium text-ink-soft">{label}</p>
      <p className={clsx("font-display text-[28px] leading-8 font-semibold tracking-[-0.01em] tabular-nums", tone === "red" ? "text-red-600" : tone === "green" ? "text-emerald-600" : tone === "blue" ? "text-brand-700" : "text-white")}>{value}</p>
      {hint && <p className="text-[13px] text-ink-mute">{hint}</p>}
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

/** Semáforo de saúde da conta/cliente. */
export function TrafficLight({ band, label }: { band: "saudavel" | "atencao" | "critico"; label?: string }) {
  const c = band === "saudavel" ? "pill-ok" : band === "atencao" ? "pill-warn" : "pill-bad";
  const fallback = band === "saudavel" ? "Saudável" : band === "atencao" ? "Atenção" : "Crítico";
  return <span className={clsx("pill", c)}>{label ?? fallback}</span>;
}

/** Anel de pontuação 0–100. */
export function ScoreRing({ score, band, size = 40 }: { score: number; band: "saudavel" | "atencao" | "critico"; size?: number }) {
  const r = (size - 6) / 2, c = 2 * Math.PI * r, off = c * (1 - score / 100);
  const color = band === "saudavel" ? "#5EE6B0" : band === "atencao" ? "#FCD267" : "#FF9A9A";
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }} title={`Pontuação ${score}/100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1E2A47" strokeWidth={4} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} />
      </svg>
      <span className="absolute text-[11px] font-bold tabular-nums text-white">{score}</span>
    </span>
  );
}
