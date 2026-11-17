/**
 * Rastreamento: detecção de tags em HTML e em contêineres do Google Tag Manager, e regras de avaliação.
 * Funções puras (sem rede) — a coleta fica em services/tracking.ts.
 *
 * Limite honesto: a análise lê o HTML entregue pelo servidor e o JavaScript público do contêiner GTM.
 * Tags injetadas por scripts próprios do site (fora do GTM) ou só após interação podem não aparecer;
 * por isso o checklist sempre inclui a validação manual no Gerenciador de Eventos / Tag Assistant.
 */

export type Detected = {
  metaPixelIds: string[];
  metaEvents: string[];
  gtmIds: string[];
  ga4Ids: string[];
  ga4Events: string[];
  googleAdsIds: string[];
  googleAdsConversions: string[];
  uaIds: string[];
  tiktokIds: string[];
  linkedinIds: string[];
  clarityIds: string[];
  hotjarIds: string[];
  consentMode: boolean;
  forms: number;
  formProviders: string[];
  whatsappLinks: number;
  title: string | null;
  noindex: boolean;
};

export type GtmContainer = {
  id: string;
  metaPixelIds: string[];
  metaEvents: string[];
  ga4Ids: string[];
  ga4Events: string[];
  googleAdsIds: string[];
  googleAdsConversions: string[];
  tiktokIds: string[];
  consentMode: boolean;
  tagCount: number;
};

export type Severity = "critical" | "high" | "medium" | "low";
export type Issue = { code: string; severity: Severity; title: string; detail: string; action: string };
export type CheckStatus = "ok" | "warn" | "fail" | "manual";
export type ChecklistItem = { label: string; status: CheckStatus; note?: string };

export type PageKind = "site" | "lp";
export type Expected = { metaPixelIds?: string[]; ga4Ids?: string[]; googleAdsIds?: string[]; gtmIds?: string[] };

export type HttpInfo = { ok: boolean; status: number; finalUrl: string; loadMs: number; error?: string | null };
export type PixelHealth = { id: string; name?: string; lastFiredTime?: string | null; isUnavailable?: boolean; error?: string | null };

const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];
const all = (re: RegExp, s: string, g = 1) => { const out: string[] = []; for (const m of s.matchAll(re)) out.push(m[g]); return out; };

/** Desfaz os escapes que aparecem dentro de strings JS do gtm.js (\x27, <, \", \/). */
export function unescapeJs(s: string) {
  return s
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\(["'\/])/g, "$1");
}

const CONVERSION_EVENTS = ["Lead", "CompleteRegistration", "Contact", "Schedule", "SubmitApplication", "Purchase", "InitiateCheckout", "Subscribe", "StartTrial"];
export const isConversionEvent = (e: string) => CONVERSION_EVENTS.some((c) => c.toLowerCase() === e.toLowerCase());
const GA4_CONVERSIONS = ["generate_lead", "sign_up", "purchase", "begin_checkout", "contact", "form_submit", "submit_lead_form", "close_convert_lead", "qualify_lead"];

function scanScripts(raw: string) {
  const s = unescapeJs(raw);
  const metaPixelIds = uniq([
    ...all(/fbq\(\s*['"]init['"]\s*,\s*['"]?(\d{10,20})/g, s),
    ...all(/facebook\.com\/tr\/?\?[^"'\s>]*?\bid=(\d{10,20})/g, s),
  ]);
  const metaEvents = uniq(all(/fbq\(\s*['"](?:track|trackCustom|trackSingle)['"]\s*,\s*(?:['"]\d{10,20}['"]\s*,\s*)?['"]([A-Za-z_][\w ]{1,40})['"]/g, s));
  const ga4Ids = uniq([
    ...all(/gtag\(\s*['"]config['"]\s*,\s*['"](G-[A-Z0-9]{6,12})['"]/g, s),
    ...all(/googletagmanager\.com\/gtag\/js\?id=(G-[A-Z0-9]{6,12})/g, s),
  ]);
  const ga4Events = uniq(all(/gtag\(\s*['"]event['"]\s*,\s*['"]([\w-]{2,40})['"]/g, s).filter((e) => e !== "conversion"));
  const googleAdsIds = uniq([
    ...all(/\b(AW-\d{6,12})\b/g, s),
  ]);
  const googleAdsConversions = uniq(all(/send_to['"]?\s*:\s*['"](AW-\d{6,12}\/[\w-]+)['"]/g, s));
  const uaIds = uniq(all(/\b(UA-\d{4,10}-\d{1,3})\b/g, s));
  const tiktokIds = uniq(all(/ttq\.load\(\s*['"]([A-Z0-9]{10,30})['"]/g, s));
  const linkedinIds = uniq(all(/_linkedin_partner_id\s*=\s*['"]?(\d{4,12})/g, s));
  const clarityIds = uniq(all(/clarity\.ms\/tag\/["']?\s*\+?\s*["']?([a-z0-9]{6,14})/g, s));
  const hotjarIds = uniq(all(/hjid\s*:\s*(\d{5,10})/g, s));
  const consentMode = /gtag\(\s*['"]consent['"]/.test(s);
  return { metaPixelIds, metaEvents, ga4Ids, ga4Events, googleAdsIds, googleAdsConversions, uaIds, tiktokIds, linkedinIds, clarityIds, hotjarIds, consentMode };
}

const FORM_PROVIDERS: [string, RegExp][] = [
  ["RD Station", /rdstation|rd-station|rdstation-forms/i],
  ["HubSpot", /hsforms|hs-scripts|js\.hsforms\.net/i],
  ["Typeform", /typeform\.com/i],
  ["Respondi", /respondi\.app/i],
  ["Google Forms", /docs\.google\.com\/forms/i],
  ["Jotform", /jotform/i],
  ["Elementor", /elementor-form/i],
  ["Kommo", /kommo\.com|amocrm/i],
  ["Tally", /tally\.so/i],
];

/** Detecta tags e pontos de conversão no HTML de uma página. */
export function detectHtml(html: string): Detected {
  const scan = scanScripts(html);
  const title = html.match(/<title[^>]*>([^<]{0,200})<\/title>/i)?.[1]?.trim() || null;
  const noindex = /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(html);
  return {
    ...scan,
    gtmIds: uniq(all(/\b(GTM-[A-Z0-9]{4,10})\b/g, html)),
    forms: (html.match(/<form\b/gi) ?? []).length,
    formProviders: FORM_PROVIDERS.filter(([, re]) => re.test(html)).map(([n]) => n),
    whatsappLinks: (html.match(/(?:wa\.me\/|api\.whatsapp\.com\/send|web\.whatsapp\.com\/send|whatsapp:\/\/send)/gi) ?? []).length,
    title,
    noindex,
  };
}

/** Lê o JavaScript público de um contêiner GTM (gtm.js?id=GTM-XXXX) e extrai o que ele dispara. */
export function parseGtmContainer(id: string, js: string): GtmContainer {
  const s = unescapeJs(js);
  const scan = scanScripts(s);
  const chunks = s.split(/\{\s*"function"\s*:\s*"/).slice(1);
  const metaPixelIds = [...scan.metaPixelIds];
  const metaEvents = [...scan.metaEvents];
  const ga4Ids = [...scan.ga4Ids];
  const ga4Events = [...scan.ga4Events];
  const googleAdsIds = [...scan.googleAdsIds];
  const googleAdsConversions = [...scan.googleAdsConversions];
  let tagCount = 0;
  for (const c of chunks) {
    const fn = c.slice(0, c.indexOf('"'));
    const body = c.slice(0, 4000);
    const v = (k: string) => body.match(new RegExp(`"vtp_${k}"\\s*:\\s*"([^"]{1,80})"`))?.[1];
    if (/^__(html|googtag|gaawe|gaawc|awct|sp|cvt_|fls|img)/.test(fn) || fn.startsWith("__cvt_")) tagCount++;
    if (fn === "__googtag" || fn === "__gaawc") { const t = v("tagId") ?? v("measurementId"); if (t) (t.startsWith("AW-") ? googleAdsIds : ga4Ids).push(t); }
    if (fn === "__gaawe") { const e = v("eventName"); if (e) ga4Events.push(e); const m = v("measurementIdOverride"); if (m?.startsWith("G-")) ga4Ids.push(m); }
    if (fn === "__awct") { const id2 = v("conversionId"); const lb = v("conversionLabel"); if (id2) { googleAdsIds.push(`AW-${id2.replace(/^AW-/, "")}`); if (lb) googleAdsConversions.push(`AW-${id2.replace(/^AW-/, "")}/${lb}`); } }
    if (fn === "__sp") { const id2 = v("conversionId"); if (id2) googleAdsIds.push(`AW-${id2.replace(/^AW-/, "")}`); }
    if (fn.startsWith("__cvt_")) {
      // Modelos da comunidade (ex.: "Facebook Pixel" da facebookarchive): pixelId + nome do evento.
      const pix = body.match(/"vtp_pixelIds?"\s*:\s*"([\d,\s]{10,200})"/)?.[1];
      if (pix) {
        metaPixelIds.push(...pix.split(/[,\s]+/).filter((x) => /^\d{10,20}$/.test(x)));
        const ev = v("standardEventName") ?? v("eventName") ?? v("customEventName");
        if (ev && ev !== "custom") metaEvents.push(ev);
      }
    }
  }
  return {
    id,
    metaPixelIds: uniq(metaPixelIds), metaEvents: uniq(metaEvents),
    ga4Ids: uniq(ga4Ids), ga4Events: uniq(ga4Events),
    googleAdsIds: uniq(googleAdsIds), googleAdsConversions: uniq(googleAdsConversions),
    tiktokIds: scan.tiktokIds, consentMode: scan.consentMode || /"__consent|consentMode|gcs=/.test(s), tagCount,
  };
}

/** Junta o que foi visto no HTML com o que os contêineres GTM disparam. */
export function mergeDetected(html: Detected, containers: GtmContainer[]) {
  const from = (k: keyof GtmContainer) => containers.flatMap((c) => c[k] as string[]);
  return {
    ...html,
    metaPixelIds: uniq([...html.metaPixelIds, ...from("metaPixelIds")]),
    metaEvents: uniq([...html.metaEvents, ...from("metaEvents")]),
    ga4Ids: uniq([...html.ga4Ids, ...from("ga4Ids")]),
    ga4Events: uniq([...html.ga4Events, ...from("ga4Events")]),
    googleAdsIds: uniq([...html.googleAdsIds, ...from("googleAdsIds")]),
    googleAdsConversions: uniq([...html.googleAdsConversions, ...from("googleAdsConversions")]),
    tiktokIds: uniq([...html.tiktokIds, ...from("tiktokIds")]),
    consentMode: html.consentMode || containers.some((c) => c.consentMode),
    pixelInHtmlAndGtm: html.metaPixelIds.filter((p) => containers.some((c) => c.metaPixelIds.includes(p))),
  };
}
export type Merged = ReturnType<typeof mergeDetected>;

const W: Record<Severity, number> = { critical: 60, high: 20, medium: 8, low: 3 };

/** Regras de avaliação. Retorna problemas, checklist e nota (0–100). */
export function evaluate(input: {
  kind: PageKind; url: string; http: HttpInfo; detected: Merged | null; containers: GtmContainer[]; gtmErrors?: string[];
  expected?: Expected; hasMetaAccount?: boolean; hasGoogleAccount?: boolean; pixels?: PixelHealth[]; now?: Date;
  /** Pixels (conjuntos de dados) vinculados às contas de anúncios Meta do cliente, quando disponíveis. */
  accountPixelIds?: string[];
}) {
  const issues: Issue[] = [];
  const add = (i: Issue) => issues.push(i);
  const { http, detected: d, kind } = input;
  const now = input.now ?? new Date();

  if (!http.ok || !d) {
    add({ code: "page_down", severity: "critical", title: "Página fora do ar ou inacessível",
      detail: http.error ? http.error : `O servidor respondeu com status ${http.status}.`,
      action: "Abra a página, confirme se carrega e verifique hospedagem/domínio. Se houver anúncios apontando para ela, pause-os até corrigir." });
    return { issues, checklist: [{ label: "Página carrega", status: "fail" as CheckStatus, note: http.error ?? `HTTP ${http.status}` }], score: 0 };
  }

  if (!http.finalUrl.startsWith("https://")) add({ code: "no_https", severity: "high", title: "Página sem HTTPS",
    detail: `A página final é ${http.finalUrl}.`, action: "Ative o certificado SSL e redirecione http → https. Navegadores e a Meta penalizam páginas inseguras." });
  if (http.loadMs > 4000) add({ code: "slow", severity: "medium", title: "Página lenta para responder",
    detail: `O HTML levou ${(http.loadMs / 1000).toFixed(1)} s para chegar (sem contar imagens e scripts).`, action: "Revise hospedagem, cache e plugins. Páginas lentas perdem cliques antes de o pixel disparar." });

  const exp = input.expected ?? {};
  const pixels = d.metaPixelIds;
  if (pixels.length === 0) {
    add({ code: "meta_pixel_missing", severity: input.hasMetaAccount || kind === "lp" ? "high" : "medium", title: "Pixel da Meta não encontrado",
      detail: input.containers.length ? "Nem o HTML nem o(s) contêiner(es) GTM publicados disparam o Pixel da Meta." : "Não há Pixel da Meta no HTML e não há GTM instalado.",
      action: "Instale o Pixel (direto ou via GTM) com PageView e o evento de conversão, e valide em Gerenciador de Eventos → Testar eventos." });
  }
  for (const want of exp.metaPixelIds ?? []) if (!pixels.includes(want)) add({ code: "meta_pixel_wrong", severity: "high", title: `Pixel esperado ${want} não está na página`,
    detail: pixels.length ? `Encontrados: ${pixels.join(", ")}.` : "Nenhum pixel encontrado.", action: "Troque o ID do pixel instalado pelo da conta de anúncios do cliente, ou atualize o pixel esperado aqui." });
  if ((exp.metaPixelIds?.length ?? 0) > 0) {
    const extra = pixels.filter((p) => !exp.metaPixelIds!.includes(p));
    if (extra.length) add({ code: "meta_pixel_extra", severity: "low", title: "Pixel extra na página", detail: `Além do esperado, a página dispara: ${extra.join(", ")}.`,
      action: "Confirme se esse pixel é de outra agência/ferramenta. Pixels sobrando não quebram nada, mas compartilham dados do visitante." });
  }
  if (!(exp.metaPixelIds?.length) && pixels.length && (input.accountPixelIds?.length ?? 0) > 0 && !pixels.some((p) => input.accountPixelIds!.includes(p)))
    add({ code: "meta_pixel_not_in_account", severity: "high", title: "Pixel da página não é das contas de anúncio do cliente",
      detail: `Página: ${pixels.join(", ")}. Contas do cliente: ${input.accountPixelIds!.join(", ")}.`,
      action: "As conversões desta página não chegam às campanhas do cliente. Instale o pixel da conta certa ou compartilhe o pixel com a conta de anúncios." });
  if (d.pixelInHtmlAndGtm.length) add({ code: "meta_pixel_duplicated", severity: "medium", title: "Pixel instalado duas vezes (HTML e GTM)",
    detail: `O pixel ${d.pixelInHtmlAndGtm.join(", ")} aparece no código da página e também no GTM.`, action: "Mantenha só um dos dois. Instalação dupla pode contar PageView e conversões em dobro." });

  const metaConv = d.metaEvents.filter(isConversionEvent);
  if (pixels.length && kind === "lp" && metaConv.length === 0) add({ code: "meta_no_conversion_event", severity: "medium", title: "Nenhum evento de conversão da Meta nesta página",
    detail: d.metaEvents.length ? `Eventos vistos: ${d.metaEvents.join(", ")}.` : "Só foi possível ver a inicialização do pixel (PageView).",
    action: "Confirme onde o Lead/Contato/Compra dispara (envio do formulário, clique no WhatsApp ou página de obrigado). Se não dispara em lugar nenhum, a campanha está otimizando às cegas." });

  if (d.ga4Ids.length === 0) add({ code: "ga4_missing", severity: d.uaIds.length ? "medium" : "low", title: "Google Analytics 4 não encontrado",
    detail: d.uaIds.length ? `Só há Universal Analytics (${d.uaIds.join(", ")}), que parou de coletar em 2023/2024.` : "Nenhuma propriedade GA4 no HTML ou no GTM.",
    action: "Crie/instale uma propriedade GA4 (via GTM de preferência) para enxergar o comportamento além do clique." });
  for (const want of exp.ga4Ids ?? []) if (!d.ga4Ids.includes(want)) add({ code: "ga4_wrong", severity: "medium", title: `GA4 esperado ${want} não está na página`,
    detail: d.ga4Ids.length ? `Encontrados: ${d.ga4Ids.join(", ")}.` : "Nenhum GA4 encontrado.", action: "Ajuste o ID de medição no GTM/site." });

  if (input.hasGoogleAccount && d.googleAdsIds.length === 0) add({ code: "gads_tag_missing", severity: kind === "lp" ? "high" : "medium", title: "Tag do Google Ads não encontrada",
    detail: "O cliente tem conta Google Ads, mas a página não carrega tag AW- nem conversão do Google Ads.", action: "Instale a tag do Google Ads e a conversão (ou importe conversões do GA4) e valide no Tag Assistant." });
  for (const want of exp.googleAdsIds ?? []) if (!d.googleAdsIds.includes(want)) add({ code: "gads_wrong", severity: "medium", title: `Tag Google Ads esperada ${want} não está na página`,
    detail: d.googleAdsIds.length ? `Encontradas: ${d.googleAdsIds.join(", ")}.` : "Nenhuma tag AW- encontrada.", action: "Confirme o ID de conversão da conta do cliente no GTM." });
  if (d.googleAdsIds.length && d.googleAdsConversions.length === 0 && !d.ga4Events.some((e) => GA4_CONVERSIONS.includes(e)) && kind === "lp")
    add({ code: "gads_no_conversion", severity: "low", title: "Tag do Google Ads sem conversão identificada",
      detail: "A tag AW- carrega, mas não encontramos o envio de uma conversão (send_to) nem evento GA4 de lead/compra.", action: "Confirme se a conversão dispara no envio do formulário/página de obrigado." });

  for (const want of exp.gtmIds ?? []) if (!d.gtmIds.includes(want)) add({ code: "gtm_wrong", severity: "medium", title: `GTM esperado ${want} não está instalado`,
    detail: d.gtmIds.length ? `Encontrados: ${d.gtmIds.join(", ")}.` : "Nenhum GTM encontrado.", action: "Instale o snippet do contêiner correto no <head> e no <body>." });
  for (const e of input.gtmErrors ?? []) add({ code: "gtm_unreadable", severity: "low", title: "Contêiner GTM não pôde ser lido", detail: e, action: "Confirme se o contêiner está publicado." });
  const emptyGtm = input.containers.filter((c) => c.tagCount === 0);
  if (emptyGtm.length) add({ code: "gtm_empty", severity: "medium", title: "Contêiner GTM publicado sem tags", detail: `${emptyGtm.map((c) => c.id).join(", ")} não dispara nenhuma tag.`,
    action: "Publique as tags (Pixel, GA4, Google Ads) no contêiner ou remova o GTM vazio." });

  if (kind === "lp" && d.forms === 0 && d.whatsappLinks === 0 && d.formProviders.length === 0) add({ code: "no_conversion_point", severity: "medium", title: "Nenhum formulário ou botão de WhatsApp encontrado",
    detail: "Não há <form>, formulário incorporado conhecido nem link de WhatsApp no HTML.", action: "Se o formulário é carregado por script, ignore. Caso contrário, a página não tem como converter." });
  if (kind === "lp" && d.whatsappLinks > 0 && !d.metaEvents.some((e) => /contact|lead|whats/i.test(e)))
    add({ code: "whatsapp_untracked", severity: "low", title: "Cliques no WhatsApp podem não estar sendo medidos",
      detail: `${d.whatsappLinks} link(s) de WhatsApp na página e nenhum evento Contact/Lead da Meta visível.`, action: "Crie no GTM um acionador de clique em links wa.me disparando Contact (Meta) e um evento GA4." });

  if (kind === "site" && d.noindex) add({ code: "noindex", severity: "low", title: "Página marcada como noindex", detail: "A tag robots impede indexação no Google.", action: "Remova o noindex se a página deve aparecer na busca orgânica." });

  for (const p of input.pixels ?? []) {
    if (p.error) continue;
    if (p.isUnavailable) add({ code: "pixel_unavailable", severity: "high", title: `Pixel ${p.id} indisponível na Meta`, detail: "A Meta marca este conjunto de dados como indisponível.", action: "Abra o Gerenciador de Eventos e verifique restrições ou propriedade do pixel." });
    else if (p.lastFiredTime) {
      const hours = (now.getTime() - new Date(p.lastFiredTime).getTime()) / 3600e3;
      if (hours > 24) add({ code: "pixel_stale", severity: hours > 72 ? "high" : "medium", title: `Pixel ${p.id} sem eventos há ${Math.round(hours)} h`,
        detail: `Último evento recebido pela Meta: ${new Date(p.lastFiredTime).toISOString().slice(0, 16).replace("T", " ")} UTC.`, action: "Se a página tem tráfego, o pixel parou de disparar. Verifique publicação do GTM, tema do site e bloqueios." });
    } else add({ code: "pixel_never_fired", severity: "medium", title: `Pixel ${p.id} nunca recebeu eventos`, detail: "A Meta não registra disparo para este pixel.", action: "Teste em Gerenciador de Eventos → Testar eventos." });
  }

  const has = (b: boolean): CheckStatus => (b ? "ok" : "fail");
  const failCodes = new Set(issues.map((i) => i.code));
  const checklist: ChecklistItem[] = [
    { label: "Página carrega com HTTPS", status: failCodes.has("no_https") ? "fail" : "ok", note: `${http.status} · ${(http.loadMs / 1000).toFixed(1)} s` },
    { label: "Pixel da Meta instalado", status: has(pixels.length > 0), note: pixels.join(", ") || undefined },
    { label: "Pixel instalado uma única vez", status: failCodes.has("meta_pixel_duplicated") ? "warn" : pixels.length ? "ok" : "fail" },
    { label: "Evento de conversão da Meta", status: metaConv.length ? "ok" : kind === "lp" ? "warn" : "manual", note: metaConv.join(", ") || "confirme na página de obrigado" },
    { label: "Pixel recebendo eventos na Meta", status: (input.pixels ?? []).some((p) => !p.error) ? (failCodes.has("pixel_stale") || failCodes.has("pixel_unavailable") || failCodes.has("pixel_never_fired") ? "fail" : "ok") : "manual",
      note: (input.pixels ?? []).some((p) => !p.error) ? undefined : "conecte a Meta com acesso ao pixel para checar automaticamente" },
    { label: "Google Analytics 4", status: d.ga4Ids.length ? "ok" : "warn", note: d.ga4Ids.join(", ") || undefined },
    { label: "Google Ads (tag + conversão)", status: d.googleAdsIds.length ? (d.googleAdsConversions.length ? "ok" : "warn") : input.hasGoogleAccount ? "fail" : "manual", note: [...d.googleAdsIds, ...d.googleAdsConversions].join(", ") || undefined },
    { label: "Google Tag Manager", status: d.gtmIds.length ? (emptyGtm.length ? "warn" : "ok") : "warn", note: d.gtmIds.join(", ") || "recomendado para gerenciar as tags" },
    { label: "Modo de consentimento (LGPD)", status: d.consentMode ? "ok" : "manual" },
    ...(kind === "lp" ? [{ label: "Ponto de conversão (formulário/WhatsApp)", status: (d.forms || d.whatsappLinks || d.formProviders.length ? "ok" : "warn") as CheckStatus,
      note: [d.forms ? `${d.forms} formulário(s)` : "", d.formProviders.join(", "), d.whatsappLinks ? `${d.whatsappLinks} link(s) WhatsApp` : ""].filter(Boolean).join(" · ") || undefined }] : []),
    { label: "Teste real no Gerenciador de Eventos / Tag Assistant", status: "manual", note: "enviar um lead de teste e ver o evento chegar" },
  ];
  const score = Math.max(0, 100 - issues.reduce((s, i) => s + W[i.severity], 0));
  return { issues, checklist, score };
}

export function worstSeverity(issues: Pick<Issue, "severity">[]): Severity | null {
  for (const s of ["critical", "high", "medium", "low"] as Severity[]) if (issues.some((i) => i.severity === s)) return s;
  return null;
}

/** Normaliza a URL digitada (acrescenta https://, remove fragmento). */
export function normalizeUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try { const u = new URL(s); u.hash = ""; if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null; return u.toString(); } catch { return null; }
}
