import Link from "next/link";
import clsx from "clsx";
import { and, eq } from "drizzle-orm";
import { CheckCircle2, AlertTriangle, XCircle, CircleDashed, Radar, ExternalLink } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/services/core";
import { trackingOverview } from "@/lib/services/tracking";
import type { CheckStatus } from "@/lib/domain/tracking";
import { Card, PageHeader, Badge, Empty, SeverityBadge, Stat, fmtDateTime, timeAgo } from "@/components/ui";
import { AddPageForm, CheckAllButton, CheckPageButton, ImportPagesButton } from "@/components/tracking-forms";
import { ConfirmSubmit } from "@/components/forms";
import { removeTrackedPageAction } from "@/app/actions";

const ST: Record<CheckStatus, [React.ReactNode, string]> = {
  ok: [<CheckCircle2 key="o" className="h-4 w-4 text-emerald-600" />, "OK"],
  warn: [<AlertTriangle key="w" className="h-4 w-4 text-amber-500" />, "Atenção"],
  fail: [<XCircle key="f" className="h-4 w-4 text-red-600" />, "Falha"],
  manual: [<CircleDashed key="m" className="h-4 w-4 text-ink-mute" />, "Validar manualmente"],
};

function ScoreBadge({ score }: { score: number | null }) {
  if (score == null) return <Badge>—</Badge>;
  return <Badge tone={score >= 85 ? "green" : score >= 60 ? "amber" : "red"}>{score}/100</Badge>;
}

const short = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

export default async function Tracking({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const sp = await searchParams;
  const u = await requireUser();
  const st = await getSettings(u.id);
  const db = await getDb();
  const rows = await trackingOverview(u.id);
  const clients = await db.select({ id: schema.clients.id, name: schema.clients.name }).from(schema.clients)
    .where(and(eq(schema.clients.userId, u.id), eq(schema.clients.isDemo, false))).orderBy(schema.clients.name);
  const selected = sp.pagina ? rows.find((r) => r.page.id === sp.pagina) : undefined;

  const checked = rows.filter((r) => r.page.lastScore != null);
  const urgent = rows.filter((r) => r.page.lastSeverity === "critical" || r.page.lastSeverity === "high").length;
  const avg = checked.length ? Math.round(checked.reduce((s, r) => s + (r.page.lastScore ?? 0), 0) / checked.length) : null;
  const last = rows.reduce<Date | null>((m, r) => (r.page.lastCheckedAt && (!m || r.page.lastCheckedAt > m) ? r.page.lastCheckedAt : m), null);
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(r.clientName, [...(groups.get(r.clientName) ?? []), r]);

  return (
    <>
      <PageHeader title="Rastreamento" subtitle="Verifica se sites e landing pages estão no ar e com Pixel da Meta, GTM, GA4 e Google Ads funcionando. Roda sozinho na rotina diária."
        actions={<><ImportPagesButton /><CheckAllButton /></>} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        <Stat label="Páginas monitoradas" value={rows.length} hint={`${groups.size} cliente(s)`} />
        <Stat label="Com problema urgente/alto" value={urgent} tone={urgent ? "red" : "green"} />
        <Stat label="Nota média" value={avg ?? "—"} hint="100 = tudo instalado e funcionando" tone={avg != null && avg < 60 ? "red" : undefined} />
        <Stat label="Última verificação" value={timeAgo(last)} hint={last ? fmtDateTime(last, st.timezone) : "rode “Verificar todas”"} />
      </div>

      {selected && (() => {
        const c = selected.check;
        const d = c?.detected;
        return (
          <Card className="mb-6" title={<span className="flex items-center gap-2">{selected.clientName} · {selected.page.label ?? short(selected.page.url)} <ScoreBadge score={selected.page.lastScore} /></span>}
            actions={<div className="flex items-center gap-2"><CheckPageButton pageId={selected.page.id} /><Link href="/rastreamento" className="btn-ghost">Fechar</Link></div>}>
            <p className="text-sm text-ink-soft mb-4"><a href={selected.page.url} target="_blank" rel="noreferrer" className="link inline-flex items-center gap-1">{selected.page.url}<ExternalLink className="h-3 w-3" /></a>
              {c && <> · verificado {fmtDateTime(c.checkedAt, st.timezone)} · HTTP {c.httpStatus ?? "—"} · {((c.loadMs ?? 0) / 1000).toFixed(1)} s</>}</p>
            {!c ? <p className="text-sm text-ink-soft">Ainda não verificada.</p> : (
              <div className="grid gap-6 lg:grid-cols-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-mute mb-2">Checklist</h3>
                  <ul className="space-y-2">{c.checklist.map((i) => (
                    <li key={i.label} className="flex items-start gap-2 text-sm">{ST[i.status][0]}<span><span className="text-ink">{i.label}</span>{i.note && <span className="block text-xs text-ink-mute">{i.note}</span>}</span></li>
                  ))}</ul>
                  {d && (
                    <>
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-mute mt-6 mb-2">O que foi encontrado</h3>
                      <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-sm">
                        <dt className="text-ink-mute">Pixel Meta</dt><dd>{d.metaPixelIds.join(", ") || "—"}</dd>
                        <dt className="text-ink-mute">Eventos Meta</dt><dd>{d.metaEvents.join(", ") || "—"}</dd>
                        <dt className="text-ink-mute">GTM</dt><dd>{d.gtmIds.length ? c.containers.map((g) => `${g.id} (${g.tagCount} tags)`).join(", ") || d.gtmIds.join(", ") : "—"}</dd>
                        <dt className="text-ink-mute">GA4</dt><dd>{d.ga4Ids.join(", ") || "—"}{d.ga4Events.length ? ` · eventos: ${d.ga4Events.join(", ")}` : ""}</dd>
                        <dt className="text-ink-mute">Google Ads</dt><dd>{[...d.googleAdsIds, ...d.googleAdsConversions].join(", ") || "—"}</dd>
                        <dt className="text-ink-mute">Outros</dt><dd>{[d.tiktokIds.length && `TikTok ${d.tiktokIds.join(", ")}`, d.linkedinIds.length && `LinkedIn ${d.linkedinIds.join(", ")}`, d.clarityIds.length && "Clarity", d.hotjarIds.length && "Hotjar", d.uaIds.length && `UA (desativado) ${d.uaIds.join(", ")}`].filter(Boolean).join(" · ") || "—"}</dd>
                        <dt className="text-ink-mute">Conversão</dt><dd>{[d.forms && `${d.forms} formulário(s)`, d.formProviders.join(", "), d.whatsappLinks && `${d.whatsappLinks} link(s) WhatsApp`].filter(Boolean).join(" · ") || "—"}</dd>
                        {c.pixels.length > 0 && <><dt className="text-ink-mute">Na Meta</dt><dd>{c.pixels.map((p) => p.error ? `${p.id}: sem acesso` : `${p.name ?? p.id}: último evento ${p.lastFiredTime ? fmtDateTime(p.lastFiredTime, st.timezone) : "nunca"}`).join(" · ")}</dd></>}
                      </dl>
                    </>
                  )}
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-mute mb-2">Pontos de atenção ({c.issues.length})</h3>
                  {c.issues.length === 0 ? <p className="text-sm text-emerald-700">Nada encontrado. Falta só o teste real no Gerenciador de Eventos.</p> : (
                    <ul className="space-y-3">{c.issues.map((i) => (
                      <li key={i.code + i.title} className="rounded-lg border border-surface-line p-3">
                        <div className="flex items-center gap-2"><SeverityBadge s={i.severity} /><span className="text-sm font-medium text-ink">{i.title}</span></div>
                        <p className="mt-1 text-sm text-ink-soft">{i.detail}</p>
                        <p className="mt-1 text-sm"><span className="font-medium text-ink">Ação: </span>{i.action}</p>
                      </li>
                    ))}</ul>
                  )}
                  <form action={removeTrackedPageAction} className="mt-6"><input type="hidden" name="pageId" value={selected.page.id} />
                    <ConfirmSubmit message="Parar de monitorar esta página? O histórico de verificações será apagado.">Remover página</ConfirmSubmit></form>
                </div>
              </div>
            )}
          </Card>
        );
      })()}

      {rows.length === 0 ? (
        <Card><Empty title="Nenhuma página monitorada" icon={<Radar className="h-8 w-8" />}>
          Clique em <b>Importar dos clientes</b> para trazer o site e as landing pages já cadastrados, ou adicione uma URL abaixo.
        </Empty></Card>
      ) : [...groups.entries()].map(([name, list]) => (
        <Card key={name} className="mb-6" title={name} pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr>{["Página", "Nota", "Tags encontradas", "Situação", "Verificada", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{list.map((r) => {
                const d = r.check?.detected;
                return (
                  <tr key={r.page.id} className={clsx("hover:bg-surface-alt/50", r.page.id === sp.pagina && "bg-brand-50/40")}>
                    <td className="td"><Link href={`/rastreamento?pagina=${r.page.id}`} className="font-medium link">{r.page.label ?? short(r.page.url)}</Link>
                      <div className="text-xs text-ink-mute flex items-center gap-1.5"><Badge>{r.page.kind === "lp" ? "LP" : "Site"}</Badge>{short(r.page.url)}</div></td>
                    <td className="td"><ScoreBadge score={r.page.lastScore} /></td>
                    <td className="td"><div className="flex flex-wrap gap-1">
                      {!r.check ? <span className="text-xs text-ink-mute">—</span> : !d ? <Badge tone="red">página inacessível</Badge> : <>
                        <Badge tone={d.metaPixelIds.length ? "blue" : "red"}>Pixel {d.metaPixelIds.length ? "✓" : "✗"}</Badge>
                        {d.gtmIds.length > 0 && <Badge tone="gray">GTM</Badge>}
                        <Badge tone={d.ga4Ids.length ? "green" : "gray"}>GA4 {d.ga4Ids.length ? "✓" : "✗"}</Badge>
                        {d.googleAdsIds.length > 0 && <Badge tone="green">Google Ads</Badge>}
                        {d.metaEvents.some((e) => e !== "PageView") && <Badge tone="violet">{d.metaEvents.filter((e) => e !== "PageView").slice(0, 2).join(", ")}</Badge>}
                      </>}
                    </div></td>
                    <td className="td">{r.page.lastSeverity ? <span className="flex items-center gap-1.5"><SeverityBadge s={r.page.lastSeverity} /><span className="text-xs text-ink-mute">{r.page.lastIssueCount} ponto(s)</span></span> : r.check ? <Badge tone="green">OK</Badge> : <span className="text-xs text-ink-mute">não verificada</span>}</td>
                    <td className="td text-xs text-ink-soft">{timeAgo(r.page.lastCheckedAt)}</td>
                    <td className="td"><CheckPageButton pageId={r.page.id} compact /></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </Card>
      ))}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Adicionar página">
          {clients.length === 0 ? <p className="text-sm text-ink-soft">Cadastre um cliente em <Link className="link" href="/clientes">Clientes e Playbooks</Link> primeiro.</p> : <AddPageForm clients={clients} />}
        </Card>
        <Card title="Como funciona">
          <ul className="space-y-2 text-sm text-ink-soft">
            <li>• Baixa a página como um visitante e lê o contêiner GTM publicado para ver o que ele dispara.</li>
            <li>• Com a Meta conectada, confere se o pixel é das contas do cliente e quando recebeu o último evento.</li>
            <li>• Avisa (app e webhook) só quando surge um problema urgente ou alto novo.</li>
            <li>• Limite: tags inseridas por scripts próprios do site, fora do GTM, podem não aparecer. Por isso o último item do checklist é sempre o teste real no Gerenciador de Eventos.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
