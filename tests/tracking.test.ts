import { describe, it, expect } from "vitest";
import { detectHtml, parseGtmContainer, mergeDetected, evaluate, normalizeUrl, worstSeverity } from "@/lib/domain/tracking";

const okHttp = { ok: true, status: 200, finalUrl: "https://lp.exemplo.com.br/", loadMs: 800 };

const LP = `<!doctype html><html><head><title>Diagnóstico grátis</title>
<script>(function(w,d,s,l,i){w[l]=w[l]||[];})(window,document,'script','dataLayer','GTM-ABC1234');</script>
<script>!function(f,b,e,v,n,t,s){}(window, document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '123456789012345');fbq('track', 'PageView');</script>
<noscript><img src="https://www.facebook.com/tr?id=123456789012345&ev=PageView&noscript=1"/></noscript>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-ABCDEF1234"></script>
<script>gtag('config','G-ABCDEF1234'); gtag('config','AW-987654321'); gtag('event','conversion',{send_to:'AW-987654321/AbCdEf'});</script>
</head><body><form action="/x"><input type="email"></form><a href="https://wa.me/5581999999999">WhatsApp</a></body></html>`;

const GTM_JS = String.raw`var data = {"resource":{"version":"12","macros":[],"tags":[
{"function":"__html","priority":0,"vtp_html":"<script>!function(f,b,e,v,n,t,s){}(window,document,\x22script\x22);fbq(\x22init\x22,\x22555555555555555\x22);fbq(\x22track\x22,\x22PageView\x22);<\/script>","tag_id":3},
{"function":"__html","vtp_html":"<script>fbq(\x27track\x27,\x27Lead\x27);<\/script>","tag_id":4},
{"function":"__googtag","vtp_tagId":"G-ZZZZZZ9999","tag_id":5},
{"function":"__gaawe","vtp_eventName":"generate_lead","vtp_measurementIdOverride":"G-ZZZZZZ9999","tag_id":6},
{"function":"__awct","vtp_conversionId":"111222333","vtp_conversionLabel":"lbl_X","tag_id":7}
]}}`;

describe("detecção no HTML", () => {
  const d = detectHtml(LP);
  it("encontra pixel, GTM, GA4, Google Ads e pontos de conversão", () => {
    expect(d.metaPixelIds).toEqual(["123456789012345"]);
    expect(d.metaEvents).toEqual(["PageView"]);
    expect(d.gtmIds).toEqual(["GTM-ABC1234"]);
    expect(d.ga4Ids).toEqual(["G-ABCDEF1234"]);
    expect(d.googleAdsIds).toEqual(["AW-987654321"]);
    expect(d.googleAdsConversions).toEqual(["AW-987654321/AbCdEf"]);
    expect(d.forms).toBe(1);
    expect(d.whatsappLinks).toBe(1);
    expect(d.title).toBe("Diagnóstico grátis");
  });
});

describe("contêiner GTM", () => {
  const c = parseGtmContainer("GTM-ABC1234", GTM_JS);
  it("lê pixel e eventos de tags HTML personalizadas (com escapes)", () => {
    expect(c.metaPixelIds).toEqual(["555555555555555"]);
    expect(c.metaEvents).toContain("Lead");
  });
  it("lê GA4, evento GA4 e conversão do Google Ads", () => {
    expect(c.ga4Ids).toEqual(["G-ZZZZZZ9999"]);
    expect(c.ga4Events).toContain("generate_lead");
    expect(c.googleAdsIds).toContain("AW-111222333");
    expect(c.googleAdsConversions).toContain("AW-111222333/lbl_X");
    expect(c.tagCount).toBe(5);
  });
  it("lê o modelo da comunidade de Pixel do Facebook", () => {
    const t = parseGtmContainer("GTM-X", `{"function":"__cvt_123_45","vtp_pixelId":"999999999999999","vtp_standardEventName":"CompleteRegistration"}`);
    expect(t.metaPixelIds).toEqual(["999999999999999"]);
    expect(t.metaEvents).toEqual(["CompleteRegistration"]);
  });
});

describe("avaliação", () => {
  it("LP completa tem nota alta e só avisos menores", () => {
    const m = mergeDetected(detectHtml(LP), [parseGtmContainer("GTM-ABC1234", GTM_JS)]);
    const r = evaluate({ kind: "lp", url: okHttp.finalUrl, http: okHttp, detected: m, containers: [parseGtmContainer("GTM-ABC1234", GTM_JS)], hasMetaAccount: true, hasGoogleAccount: true });
    expect(r.issues.map((i) => i.code)).not.toContain("meta_pixel_missing");
    expect(r.issues.map((i) => i.code)).not.toContain("meta_no_conversion_event");
    expect(r.score).toBeGreaterThanOrEqual(80);
  });

  it("página fora do ar é crítica e nota zero", () => {
    const r = evaluate({ kind: "lp", url: "https://x.com", http: { ok: false, status: 500, finalUrl: "https://x.com", loadMs: 100 }, detected: null, containers: [] });
    expect(r.issues[0].code).toBe("page_down");
    expect(worstSeverity(r.issues)).toBe("critical");
    expect(r.score).toBe(0);
  });

  it("LP sem pixel, com conta Meta, é problema alto", () => {
    const m = mergeDetected(detectHtml("<html><body><form></form></body></html>"), []);
    const r = evaluate({ kind: "lp", url: okHttp.finalUrl, http: okHttp, detected: m, containers: [], hasMetaAccount: true });
    expect(r.issues.find((i) => i.code === "meta_pixel_missing")?.severity).toBe("high");
  });

  it("pixel duplicado (HTML + GTM) e pixel esperado diferente", () => {
    const html = detectHtml(`<script>fbq('init','555555555555555');fbq('track','Lead');</script>`);
    const c = parseGtmContainer("GTM-1", GTM_JS);
    const r = evaluate({ kind: "lp", url: okHttp.finalUrl, http: okHttp, detected: mergeDetected(html, [c]), containers: [c], expected: { metaPixelIds: ["777777777777777"] } });
    const codes = r.issues.map((i) => i.code);
    expect(codes).toContain("meta_pixel_duplicated");
    expect(codes).toContain("meta_pixel_wrong");
  });

  it("pixel sem eventos há mais de 72 h é alto", () => {
    const m = mergeDetected(detectHtml(LP), []);
    const now = new Date("2026-11-17T12:00:00Z");
    const r = evaluate({ kind: "site", url: okHttp.finalUrl, http: okHttp, detected: m, containers: [], now,
      pixels: [{ id: "123456789012345", lastFiredTime: "2026-11-13T12:00:00Z" }] });
    expect(r.issues.find((i) => i.code === "pixel_stale")?.severity).toBe("high");
  });

  it("sem HTTPS e lento", () => {
    const m = mergeDetected(detectHtml(LP), []);
    const r = evaluate({ kind: "site", url: "http://x.com", http: { ok: true, status: 200, finalUrl: "http://x.com/", loadMs: 6000 }, detected: m, containers: [] });
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["no_https", "slow"]));
  });
});

describe("normalizeUrl", () => {
  it.each([
    ["exemplo.com.br/lp", "https://exemplo.com.br/lp"],
    ["https://exemplo.com/#topo", "https://exemplo.com/"],
    ["  http://a.b/c?x=1 ", "http://a.b/c?x=1"],
  ])("%s → %s", (i, o) => expect(normalizeUrl(i)).toBe(o));
  it("rejeita lixo", () => { expect(normalizeUrl("nada")).toBeNull(); expect(normalizeUrl("")).toBeNull(); });
});
