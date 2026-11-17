/** Fase 6 — verificação de rastreamento de sites e landing pages. */
import { lookup } from "node:dns/promises";
import net from "node:net";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, getRaw, schema } from "@/db";
import type { TrackedPage } from "@/db/schema";
import { getCreds } from "@/lib/integrations/store";
import * as meta from "@/lib/integrations/meta";
import {
  detectHtml, evaluate, mergeDetected, normalizeUrl, parseGtmContainer, worstSeverity,
  type GtmContainer, type HttpInfo, type PixelHealth,
} from "@/lib/domain/tracking";
import { logActivity, notify } from "./core";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 MediaOpsAI-Tracking/1.0";
const MAX_BYTES = 3_000_000;

function privateIp(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

/** Bloqueia endereços internos (proteção contra SSRF): só sites públicos podem ser verificados. */
async function assertPublic(url: string) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error("Endereço interno não permitido.");
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.some((a) => privateIp(a.address))) throw new Error("Endereço interno não permitido.");
}

async function readLimited(res: Response) {
  const reader = res.body?.getReader();
  if (!reader) return await res.text();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); total += value.length;
    if (total > MAX_BYTES) { await reader.cancel(); break; }
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}

async function fetchPage(url: string): Promise<{ http: HttpInfo; html: string | null }> {
  const started = Date.now();
  let current = url;
  try {
    // Redirecionamentos manuais para validar cada destino.
    for (let hop = 0; hop < 6; hop++) {
      await assertPublic(current);
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 20000);
      const res = await fetch(current, { redirect: "manual", signal: ctrl.signal, headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "pt-BR,pt;q=0.9" } })
        .finally(() => clearTimeout(t));
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { current = new URL(res.headers.get("location")!, current).toString(); continue; }
      const html = res.ok ? await readLimited(res) : null;
      return { http: { ok: res.ok, status: res.status, finalUrl: current, loadMs: Date.now() - started, error: res.ok ? null : `O servidor respondeu ${res.status}.` }, html };
    }
    return { http: { ok: false, status: 0, finalUrl: current, loadMs: Date.now() - started, error: "Redirecionamentos demais." }, html: null };
  } catch (e) {
    const err = e as Error & { code?: string; cause?: { code?: string } };
    const code = err.code ?? err.cause?.code;
    const msg = err.name === "AbortError" ? "A página não respondeu em 20 s."
      : code === "ENOTFOUND" || /ENOTFOUND/.test(err.message) ? "Domínio não encontrado (DNS não resolve). Confira se a URL está certa e se o domínio não expirou."
      : code === "ECONNREFUSED" ? "O servidor recusou a conexão."
      : /certificate|SSL|TLS/i.test(err.message + (code ?? "")) ? "Certificado SSL inválido ou expirado."
      : err.message;
    return { http: { ok: false, status: 0, finalUrl: current, loadMs: Date.now() - started, error: msg }, html: null };
  }
}

async function fetchGtm(id: string): Promise<GtmContainer> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  const res = await fetch(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`, { signal: ctrl.signal, headers: { "User-Agent": UA } }).finally(() => clearTimeout(t));
  if (!res.ok) throw new Error(`${id}: o Google respondeu ${res.status} (contêiner inexistente ou não publicado).`);
  return parseGtmContainer(id, await res.text());
}

/** Contexto do cliente: contas de anúncio e pixels vinculados às contas Meta. */
async function clientContext(userId: string, clientId: string) {
  const db = await getDb();
  const accounts = await db.select().from(schema.adAccounts).where(and(eq(schema.adAccounts.clientId, clientId), eq(schema.adAccounts.isDemo, false)));
  const metaAccs = accounts.filter((a) => a.platform === "meta");
  const token = (await getCreds(userId, "meta").catch(() => null))?.accessToken ?? null;
  const accountPixelIds: string[] = [];
  if (token) for (const a of metaAccs) {
    try { accountPixelIds.push(...(await meta.adAccountPixels(token, a.externalId)).map((p) => p.id)); } catch { /* sem acesso aos pixels da conta */ }
  }
  return { token, hasMetaAccount: metaAccs.length > 0, hasGoogleAccount: accounts.some((a) => a.platform === "google"), accountPixelIds: [...new Set(accountPixelIds)] };
}

export async function checkPage(userId: string, pageId: string, ctxCache?: Map<string, Awaited<ReturnType<typeof clientContext>>>) {
  const db = await getDb();
  const [page] = await db.select().from(schema.trackedPages).where(and(eq(schema.trackedPages.id, pageId), eq(schema.trackedPages.userId, userId)));
  if (!page) throw new Error("Página não encontrada.");
  let ctx = ctxCache?.get(page.clientId);
  if (!ctx) { ctx = await clientContext(userId, page.clientId); ctxCache?.set(page.clientId, ctx); }

  const { http, html } = await fetchPage(page.url);
  const containers: GtmContainer[] = [];
  const gtmErrors: string[] = [];
  let detected = null;
  const pixels: PixelHealth[] = [];
  if (html) {
    const d = detectHtml(html);
    for (const id of d.gtmIds.slice(0, 5)) {
      try { containers.push(await fetchGtm(id)); } catch (e) { gtmErrors.push((e as Error).message); }
    }
    detected = mergeDetected(d, containers);
    if (ctx.token) for (const id of detected.metaPixelIds.slice(0, 5)) {
      try {
        const p = await meta.pixelHealth(ctx.token, id);
        pixels.push({ id, name: p.name, lastFiredTime: p.last_fired_time ?? null, isUnavailable: !!p.is_unavailable });
      } catch (e) { pixels.push({ id, error: (e as Error).message }); }
    }
  }
  const r = evaluate({ kind: page.kind, url: page.url, http, detected, containers, gtmErrors, expected: page.expected,
    hasMetaAccount: ctx.hasMetaAccount, hasGoogleAccount: ctx.hasGoogleAccount, pixels, accountPixelIds: ctx.accountPixelIds });
  const worst = worstSeverity(r.issues);

  const [prev] = await db.select({ issues: schema.trackingChecks.issues }).from(schema.trackingChecks).where(eq(schema.trackingChecks.pageId, page.id)).orderBy(desc(schema.trackingChecks.checkedAt)).limit(1);
  await db.insert(schema.trackingChecks).values({
    pageId: page.id, httpStatus: http.status || null, finalUrl: http.finalUrl, loadMs: http.loadMs, error: http.error ?? null,
    detected, containers, pixels, issues: r.issues, checklist: r.checklist, score: r.score,
  });
  await db.update(schema.trackedPages).set({ lastCheckedAt: new Date(), lastScore: r.score, lastSeverity: worst, lastIssueCount: r.issues.length }).where(eq(schema.trackedPages.id, page.id));
  // Mantém só as 30 últimas verificações por página.
  await (await getRaw()).query(`DELETE FROM tracking_checks WHERE page_id = $1 AND id NOT IN (SELECT id FROM tracking_checks WHERE page_id = $1 ORDER BY checked_at DESC LIMIT 30)`, [page.id]);

  // Notifica só problemas críticos/altos que são novos em relação à verificação anterior.
  const before = new Set((prev?.issues ?? []).map((i) => i.code));
  const [client] = await db.select({ name: schema.clients.name }).from(schema.clients).where(eq(schema.clients.id, page.clientId));
  for (const i of r.issues.filter((x) => (x.severity === "critical" || x.severity === "high") && !before.has(x.code))) {
    await notify(userId, { kind: "tracking", severity: i.severity, title: `${client?.name ?? "Cliente"} · ${i.title}`, body: `${page.label ?? page.url}\n${i.detail}\nAção: ${i.action}`,
      link: `/rastreamento?pagina=${page.id}`, fingerprint: `track:${page.id}:${i.code}` });
  }
  return { page, score: r.score, issues: r.issues, worst };
}

export async function runTrackingChecks(userId: string, opts: { clientId?: string } = {}) {
  const db = await getDb();
  const where = [eq(schema.trackedPages.userId, userId), eq(schema.trackedPages.active, true)];
  if (opts.clientId) where.push(eq(schema.trackedPages.clientId, opts.clientId));
  const pages = await db.select({ id: schema.trackedPages.id }).from(schema.trackedPages).where(and(...where));
  const cache = new Map();
  const results: { id: string; ok: boolean; error?: string; worst?: string | null }[] = [];
  const queue = [...pages];
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      try { const r = await checkPage(userId, p.id, cache); results.push({ id: p.id, ok: true, worst: r.worst }); }
      catch (e) { results.push({ id: p.id, ok: false, error: (e as Error).message }); }
    }
  }));
  await logActivity({ userId, actor: "system", action: "tracking.checked", details: { pages: results.length, problems: results.filter((r) => r.worst === "critical" || r.worst === "high").length } });
  return results;
}

export async function addPage(userId: string, input: { clientId: string; url: string; label?: string | null; kind: "site" | "lp"; expected?: TrackedPage["expected"] }) {
  const url = normalizeUrl(input.url);
  if (!url) throw new Error("URL inválida.");
  const db = await getDb();
  const [c] = await db.select({ id: schema.clients.id }).from(schema.clients).where(and(eq(schema.clients.id, input.clientId), eq(schema.clients.userId, userId)));
  if (!c) throw new Error("Cliente não encontrado.");
  const [row] = await db.insert(schema.trackedPages).values({ userId, clientId: c.id, url, label: input.label ?? null, kind: input.kind, expected: input.expected ?? {} })
    .onConflictDoNothing().returning();
  if (!row) throw new Error("Essa página já está cadastrada para este cliente.");
  return row;
}

/** Importa site e landing pages já cadastrados nos clientes. */
export async function importFromClients(userId: string) {
  const db = await getDb();
  const clients = await db.select().from(schema.clients).where(and(eq(schema.clients.userId, userId), eq(schema.clients.isDemo, false)));
  let added = 0;
  for (const c of clients) {
    const items = [...(c.website ? [{ url: c.website, kind: "site" as const }] : []), ...c.landingPages.map((u) => ({ url: u, kind: "lp" as const }))];
    for (const it of items) {
      const url = normalizeUrl(it.url);
      if (!url) continue;
      const r = await db.insert(schema.trackedPages).values({ userId, clientId: c.id, url, kind: it.kind, label: it.kind === "site" ? "Site" : null }).onConflictDoNothing().returning({ id: schema.trackedPages.id });
      added += r.length;
    }
  }
  return added;
}

export async function trackingOverview(userId: string) {
  const db = await getDb();
  const pages = await db.select({ page: schema.trackedPages, clientName: schema.clients.name }).from(schema.trackedPages)
    .innerJoin(schema.clients, eq(schema.clients.id, schema.trackedPages.clientId))
    .where(eq(schema.trackedPages.userId, userId)).orderBy(schema.clients.name, schema.trackedPages.createdAt);
  const ids = pages.map((p) => p.page.id);
  const latest = new Map<string, typeof schema.trackingChecks.$inferSelect>();
  if (ids.length) {
    const rows = await db.select().from(schema.trackingChecks).where(inArray(schema.trackingChecks.pageId, ids)).orderBy(desc(schema.trackingChecks.checkedAt));
    for (const r of rows) if (!latest.has(r.pageId)) latest.set(r.pageId, r);
  }
  return pages.map((p) => ({ ...p, check: latest.get(p.page.id) ?? null }));
}
