/** Cliente da Meta Marketing API (Graph API). Somente endpoints oficiais. */
import { http } from "./http";
import type { AdRef, CampaignRef } from "@/db/schema";

const V = () => process.env.META_API_VERSION || "v24.0";
const base = () => `https://graph.facebook.com/${V()}`;
const P = "Meta";

function url(path: string, token: string, params: Record<string, string | number | undefined> = {}) {
  const u = new URL(`${base()}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, String(v));
  u.searchParams.set("access_token", token);
  return u.toString();
}

async function paged<T>(first: string): Promise<T[]> {
  const out: T[] = [];
  let next: string | undefined = first;
  let guard = 0;
  while (next && guard++ < 50) {
    const r: { data: T[]; paging?: { next?: string } } = await http(P, next);
    out.push(...(r.data ?? []));
    next = r.paging?.next;
  }
  return out;
}

export const actId = (id: string) => (id.startsWith("act_") ? id : `act_${id}`);

export async function me(token: string) {
  return http<{ id: string; name: string }>(P, url("me", token, { fields: "id,name" }));
}

export async function listAdAccounts(token: string) {
  return paged<{ id: string; account_id: string; name: string; account_status: number; currency: string; timezone_name: string }>(
    url("me/adaccounts", token, { fields: "id,account_id,name,account_status,currency,timezone_name", limit: 200 }));
}

const STATUS: Record<number, string> = { 1: "ACTIVE", 2: "DISABLED", 3: "UNSETTLED", 7: "PENDING_RISK_REVIEW", 8: "PENDING_SETTLEMENT", 9: "IN_GRACE_PERIOD", 100: "PENDING_CLOSURE", 101: "CLOSED", 201: "ANY_ACTIVE", 202: "ANY_CLOSED" };

export async function accountSnapshot(token: string, accountId: string) {
  const a = await http<{ name: string; account_status: number; disable_reason?: number; currency: string; amount_spent?: string; spend_cap?: string }>(
    P, url(actId(accountId), token, { fields: "name,account_status,disable_reason,currency,amount_spent,spend_cap" }));
  const status = STATUS[a.account_status] ?? String(a.account_status);
  const spendCap = a.spend_cap ? Number(a.spend_cap) / 100 : null;
  const amountSpent = a.amount_spent ? Number(a.amount_spent) / 100 : null;
  let paymentIssue: string | null = null;
  if (a.account_status === 3) paymentIssue = "pagamento pendente (conta com saldo devedor)";
  else if (a.account_status === 9) paymentIssue = "conta em período de carência de pagamento";
  else if (a.account_status === 8) paymentIssue = "liquidação de pagamento pendente";
  else if (a.account_status === 2) paymentIssue = `conta desativada${a.disable_reason ? ` (motivo ${a.disable_reason})` : ""}`;
  else if (spendCap && amountSpent != null && amountSpent >= spendCap) paymentIssue = "limite de gastos da conta atingido";

  const campaigns = await paged<{ id: string; name: string; effective_status: string; daily_budget?: string }>(
    url(`${actId(accountId)}/campaigns`, token, { fields: "id,name,effective_status,daily_budget", effective_status: JSON.stringify(["ACTIVE"]), limit: 200 }));
  const activeCampaigns: CampaignRef[] = campaigns.map((c) => ({ id: c.id, name: c.name, status: c.effective_status, dailyBudget: c.daily_budget ? Number(c.daily_budget) / 100 : null }));

  const ads = await paged<{ id: string; name: string; campaign_id: string; ad_review_feedback?: { global?: Record<string, string> } }>(
    url(`${actId(accountId)}/ads`, token, { fields: "id,name,campaign_id,ad_review_feedback", effective_status: JSON.stringify(["DISAPPROVED"]), limit: 100 }));
  const disapprovedAds: AdRef[] = ads.map((x) => ({ id: x.id, name: x.name, campaignId: x.campaign_id, reason: x.ad_review_feedback?.global ? Object.keys(x.ad_review_feedback.global).join(", ") : undefined }));

  return { name: a.name, currency: a.currency, accountStatus: status, paymentIssue, spendCap, amountSpent, activeCampaigns, disapprovedAds };
}

type Action = { action_type: string; value: string };
const pick = (arr: Action[] | undefined, types: string[]) => {
  if (!arr) return 0;
  for (const t of types) { const f = arr.find((a) => a.action_type === t); if (f) return Number(f.value) || 0; }
  return 0;
};
const LEAD = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];
const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
const CHECKOUT = ["omni_initiated_checkout", "initiate_checkout", "offsite_conversion.fb_pixel_initiate_checkout"];

export type DailyCampaignMetric = {
  date: string; campaignId: string; campaignName: string; spend: number; impressions: number; reach: number;
  linkClicks: number; landingPageViews: number; leads: number; checkouts: number; purchases: number; revenue: number;
};

/** Insights diários por campanha. Usa a configuração de atribuição da própria conta. */
export async function dailyInsights(token: string, accountId: string, since: string, until: string): Promise<DailyCampaignMetric[]> {
  const rows = await paged<any>(url(`${actId(accountId)}/insights`, token, {
    level: "campaign", time_increment: 1, time_range: JSON.stringify({ since, until }), limit: 500,
    use_account_attribution_setting: "true",
    fields: "campaign_id,campaign_name,spend,impressions,reach,inline_link_clicks,actions,action_values",
  }));
  return rows.map((r) => ({
    date: r.date_start, campaignId: r.campaign_id, campaignName: r.campaign_name,
    spend: Number(r.spend) || 0, impressions: Number(r.impressions) || 0, reach: Number(r.reach) || 0,
    linkClicks: Number(r.inline_link_clicks) || 0, landingPageViews: pick(r.actions, ["landing_page_view"]),
    leads: pick(r.actions, LEAD), checkouts: pick(r.actions, CHECKOUT), purchases: pick(r.actions, PURCHASE),
    revenue: pick(r.action_values, PURCHASE),
  }));
}

/** Pixels (conjuntos de dados) vinculados a uma conta de anúncios. */
export async function adAccountPixels(token: string, accountId: string) {
  return paged<{ id: string; name: string }>(url(`${actId(accountId)}/adspixels`, token, { fields: "id,name", limit: 50 }));
}

/** Saúde de um pixel: último disparo e disponibilidade (requer acesso ao pixel). */
export async function pixelHealth(token: string, pixelId: string) {
  return http<{ id: string; name?: string; last_fired_time?: string; is_unavailable?: boolean }>(
    P, url(pixelId, token, { fields: "id,name,last_fired_time,is_unavailable" }), { retries: 1, timeoutMs: 15000 });
}

/** Ações que exigem aprovação prévia. Orçamento em unidades da moeda (convertido para centavos). */
export async function updateCampaign(token: string, campaignId: string, patch: { status?: "ACTIVE" | "PAUSED"; dailyBudget?: number }) {
  const body = new URLSearchParams();
  if (patch.status) body.set("status", patch.status);
  if (patch.dailyBudget != null) body.set("daily_budget", String(Math.round(patch.dailyBudget * 100)));
  body.set("access_token", token);
  return http<{ success: boolean }>(P, `${base()}/${campaignId}`, { method: "POST", body, retries: 0 });
}
