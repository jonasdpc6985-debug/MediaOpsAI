/** Utilidades de data com fuso horário (sem dependências externas). Datas de calendário em "YYYY-MM-DD". */

export type LocalParts = { date: string; hour: number; minute: number; weekday: number };

/** Partes locais de um instante em um fuso IANA. weekday: 0=domingo..6=sábado */
export function localParts(instant: Date, tz: string): LocalParts {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
  });
  const p = Object.fromEntries(f.formatToParts(instant).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), weekday: wd };
}

export function addDays(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day + n));
  return dt.toISOString().slice(0, 10);
}

export function weekdayOf(d: string): number {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

export function isBusinessDay(d: string, holidays: string[] = [], workdays: number[] = [1, 2, 3, 4, 5]) {
  return workdays.includes(weekdayOf(d)) && !holidays.includes(d);
}

export function nextBusinessDay(d: string, holidays: string[] = [], workdays?: number[]) {
  let x = addDays(d, 1);
  while (!isBusinessDay(x, holidays, workdays)) x = addDays(x, 1);
  return x;
}

export function addBusinessDays(d: string, n: number, holidays: string[] = [], workdays?: number[]) {
  let x = d;
  for (let i = 0; i < n; i++) x = nextBusinessDay(x, holidays, workdays);
  return x;
}

export type Complexity = "simple" | "moderate" | "complex";

/**
 * Regras de prazo:
 * - Data-base = dia local da criação. Se criada às 12h00 ou depois, data-base = próximo dia útil.
 * - Se a data-base cair em fim de semana/feriado, vai para o próximo dia útil.
 * - simples: data-base; moderada/complexa: data-base + N dias úteis (configurável; padrão 2 e 3).
 * - urgente: força a regra de tarefa simples.
 */
export function computeDueDate(opts: {
  createdAt: Date; tz: string; complexity: Complexity; holidays?: string[];
  dueDays?: { simple: number; moderate: number; complex: number }; urgent?: boolean; workdays?: number[];
}): string {
  const { createdAt, tz, holidays = [], workdays } = opts;
  const dueDays = opts.dueDays ?? { simple: 0, moderate: 2, complex: 3 };
  const lp = localParts(createdAt, tz);
  let base = lp.date;
  if (lp.hour >= 12) base = nextBusinessDay(base, holidays, workdays);
  else if (!isBusinessDay(base, holidays, workdays)) base = nextBusinessDay(base, holidays, workdays);
  const n = opts.urgent ? dueDays.simple : dueDays[opts.complexity];
  return addBusinessDays(base, Math.max(0, n), holidays, workdays);
}

/** Converte data local (YYYY-MM-DD) + hora local para instante UTC no fuso informado. */
export function zonedToUtc(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const lp = localParts(guess, tz);
  const asUtc = Date.UTC(Number(lp.date.slice(0, 4)), Number(lp.date.slice(5, 7)) - 1, Number(lp.date.slice(8, 10)), lp.hour, lp.minute);
  return new Date(guess.getTime() - (asUtc - guess.getTime()));
}

export function daysInMonth(d: string) {
  const [y, m] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function formatBR(d: string) {
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}
