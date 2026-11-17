/** Serviço de rastreamento com banco real (PGlite em memória), DNS e HTTP simulados. */
import { describe, it, expect, beforeAll, vi } from "vitest";
import crypto from "node:crypto";

process.env.PGLITE_DIR = "memory://";
process.env.ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) => [{ address: host === "interno.exemplo.com" ? "10.0.0.5" : "93.184.216.34", family: 4 }]),
}));

let lpHtml = `<html><head><title>LP</title><script>(function(w,d,s,l,i){})(window,document,'script','dataLayer','GTM-TEST123');</script></head>
<body><form><input type="email"></form><a href="https://wa.me/5581">Whats</a></body></html>`;
const gtm = String.raw`{"resource":{"tags":[{"function":"__html","vtp_html":"<script>fbq(\x27init\x27,\x27111111111111111\x27);fbq(\x27track\x27,\x27PageView\x27);fbq(\x27track\x27,\x27Lead\x27);<\/script>"},{"function":"__googtag","vtp_tagId":"G-AAAAAA1111"}]}}`;

vi.stubGlobal("fetch", vi.fn(async (input: any) => {
  const url = String(input);
  if (url.startsWith("https://lp.cliente.com.br")) return new Response(lpHtml, { status: 200, headers: { "content-type": "text/html" } });
  if (url.startsWith("http://cliente.com.br")) return new Response(null, { status: 301, headers: { location: "https://cliente.com.br/" } });
  if (url.startsWith("https://cliente.com.br")) return new Response("<html><body>sem tags</body></html>", { status: 200 });
  if (url.startsWith("https://fora.cliente.com.br")) return new Response("erro", { status: 503 });
  if (url.includes("googletagmanager.com/gtm.js?id=GTM-TEST123")) return new Response(gtm, { status: 200 });
  if (url.includes("/act_999/adspixels")) return new Response(JSON.stringify({ data: [{ id: "111111111111111", name: "Pixel Cliente" }] }), { status: 200 });
  if (url.includes("graph.facebook.com") && url.includes("/111111111111111?")) return new Response(JSON.stringify({ id: "111111111111111", name: "Pixel Cliente", last_fired_time: new Date(Date.now() - 3600e3).toISOString(), is_unavailable: false }), { status: 200 });
  return new Response(JSON.stringify({ error: { message: "not mocked " + url } }), { status: 404 });
}));

let userId = "", clientId = "";

beforeAll(async () => {
  const { getDb, schema } = await import("@/db");
  const { saveIntegration } = await import("@/lib/integrations/store");
  const { getSettings } = await import("@/lib/services/core");
  const db = await getDb();
  const [u] = await db.insert(schema.users).values({ email: "t@b.c", name: "Jonas", passwordHash: "x" }).returning();
  userId = u.id;
  await getSettings(userId);
  const [c] = await db.insert(schema.clients).values({ userId, name: "Cliente LP", website: "http://cliente.com.br", landingPages: ["https://lp.cliente.com.br/oferta"] }).returning();
  clientId = c.id;
  await db.insert(schema.adAccounts).values({ clientId, platform: "meta", externalId: "999", name: "Conta Meta" });
  await saveIntegration(userId, "meta", { accessToken: "tok" }, { status: "connected" });
});

describe("rastreamento", () => {
  it("importa site e LPs do cadastro do cliente (sem duplicar)", async () => {
    const { importFromClients } = await import("@/lib/services/tracking");
    expect(await importFromClients(userId)).toBe(2);
    expect(await importFromClients(userId)).toBe(0);
  });

  it("verifica a LP lendo o GTM e a saúde do pixel na Meta", async () => {
    const { runTrackingChecks, trackingOverview } = await import("@/lib/services/tracking");
    await runTrackingChecks(userId);
    const rows = await trackingOverview(userId);
    const lp = rows.find((r) => r.page.kind === "lp")!;
    expect(lp.check?.detected?.metaPixelIds).toEqual(["111111111111111"]);
    expect(lp.check?.detected?.metaEvents).toContain("Lead");
    expect(lp.check?.detected?.ga4Ids).toEqual(["G-AAAAAA1111"]);
    expect(lp.check?.pixels[0].name).toBe("Pixel Cliente");
    const codes = lp.check!.issues.map((i) => i.code);
    expect(codes).not.toContain("meta_pixel_missing");
    expect(codes).not.toContain("meta_pixel_not_in_account");
    expect(lp.page.lastScore).toBeGreaterThanOrEqual(85);

    const site = rows.find((r) => r.page.kind === "site")!;
    expect(site.check?.finalUrl).toBe("https://cliente.com.br/");
    expect(site.check!.issues.map((i) => i.code)).toContain("meta_pixel_missing");
  });

  it("acusa pixel de outra conta e notifica problema novo", async () => {
    const { getDb, schema } = await import("@/db");
    const { trackingOverview, checkPage } = await import("@/lib/services/tracking");
    lpHtml = `<html><script>fbq('init','222222222222222');fbq('track','Lead');</script><form></form></html>`;
    const lp = (await trackingOverview(userId)).find((r) => r.page.kind === "lp")!;
    const r = await checkPage(userId, lp.page.id);
    expect(r.issues.map((i) => i.code)).toContain("meta_pixel_not_in_account");
    const db = await getDb();
    const ns = await db.select().from(schema.notifications);
    expect(ns.some((n) => n.kind === "tracking" && n.title.includes("não é das contas"))).toBe(true);
  });

  it("página fora do ar vira crítico", async () => {
    const { addPage, checkPage } = await import("@/lib/services/tracking");
    const p = await addPage(userId, { clientId, url: "fora.cliente.com.br", kind: "lp" });
    const r = await checkPage(userId, p.id);
    expect(r.worst).toBe("critical");
    expect(r.score).toBe(0);
  });

  it("bloqueia endereços internos (SSRF)", async () => {
    const { addPage, checkPage } = await import("@/lib/services/tracking");
    const p = await addPage(userId, { clientId, url: "https://interno.exemplo.com/admin", kind: "site" });
    const r = await checkPage(userId, p.id);
    expect(r.issues[0].detail).toContain("Endereço interno");
  });
});
