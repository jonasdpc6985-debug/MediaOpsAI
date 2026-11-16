/** Google OAuth (Ads + Drive), Google Ads API (REST/GAQL) e Google Drive API. */
import { http } from "./http";

const ADS_V = () => process.env.GOOGLE_ADS_API_VERSION || "v23";
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/adwords", "https://www.googleapis.com/auth/drive.readonly", "openid", "email"];

export function authUrl(state: string, redirectUri: string) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID ?? "");
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  u.searchParams.set("state", state);
  return u.toString();
}

export async function exchangeCode(code: string, redirectUri: string) {
  return http<{ access_token: string; refresh_token?: string; expires_in: number; scope: string; id_token?: string }>("Google", "https://oauth2.googleapis.com/token", {
    method: "POST", retries: 0,
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
}

const tokenCache = new Map<string, { token: string; exp: number }>();
export async function accessToken(refreshToken: string) {
  const c = tokenCache.get(refreshToken);
  if (c && c.exp > Date.now() + 60000) return c.token;
  const r = await http<{ access_token: string; expires_in: number }>("Google", "https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ refresh_token: refreshToken, client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "", grant_type: "refresh_token" }),
  });
  tokenCache.set(refreshToken, { token: r.access_token, exp: Date.now() + r.expires_in * 1000 });
  return r.access_token;
}

const cid = (id: string) => id.replace(/-/g, "");
// Developer tokens foram descontinuados pelo Google em 09/2026; header vazio causa erro 400. Só envia se definido.
const devHeader = (): Record<string, string> =>
  process.env.GOOGLE_ADS_DEVELOPER_TOKEN ? { "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN } : {};

async function gaql<T = any>(refreshToken: string, customerId: string, query: string, loginCustomerId?: string): Promise<T[]> {
  const token = await accessToken(refreshToken);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`, ...devHeader(), "Content-Type": "application/json",
  };
  if (loginCustomerId) headers["login-customer-id"] = cid(loginCustomerId);
  const chunks = await http<{ results?: T[] }[]>("Google Ads", `https://googleads.googleapis.com/${ADS_V()}/customers/${cid(customerId)}/googleAds:searchStream`, {
    method: "POST", headers, body: JSON.stringify({ query }),
  });
  return chunks.flatMap((c) => c.results ?? []);
}

export async function listAccessibleCustomers(refreshToken: string) {
  const token = await accessToken(refreshToken);
  const r = await http<{ resourceNames: string[] }>("Google Ads", `https://googleads.googleapis.com/${ADS_V()}/customers:listAccessibleCustomers`, {
    headers: { Authorization: `Bearer ${token}`, ...devHeader() },
  });
  return r.resourceNames.map((n) => n.split("/")[1]);
}

export async function adsDaily(refreshToken: string, customerId: string, since: string, until: string, loginCustomerId?: string) {
  const rows = await gaql(refreshToken, customerId, `
    SELECT campaign.id, campaign.name, campaign.status, segments.date,
           metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value
    FROM campaign WHERE segments.date BETWEEN '${since}' AND '${until}'`, loginCustomerId);
  return rows.map((r: any) => ({
    date: r.segments.date, campaignId: String(r.campaign.id), campaignName: r.campaign.name, campaignStatus: r.campaign.status,
    spend: Number(r.metrics.costMicros ?? 0) / 1e6, impressions: Number(r.metrics.impressions ?? 0),
    // Em Search, "clicks" são cliques no anúncio que levam ao destino (equivalente a clique no link).
    linkClicks: Number(r.metrics.clicks ?? 0), conversions: Number(r.metrics.conversions ?? 0), revenue: Number(r.metrics.conversionsValue ?? 0),
  }));
}

export async function adsSnapshot(refreshToken: string, customerId: string, loginCustomerId?: string) {
  const camps = await gaql(refreshToken, customerId, `
    SELECT campaign.id, campaign.name, campaign.status, campaign_budget.amount_micros
    FROM campaign WHERE campaign.status = 'ENABLED'`, loginCustomerId);
  const disapproved = await gaql(refreshToken, customerId, `
    SELECT ad_group_ad.ad.id, ad_group_ad.ad.name, campaign.id, ad_group_ad.policy_summary.approval_status
    FROM ad_group_ad WHERE ad_group_ad.policy_summary.approval_status = 'DISAPPROVED' AND ad_group_ad.status = 'ENABLED'`, loginCustomerId);
  const cust = await gaql(refreshToken, customerId, `SELECT customer.descriptive_name, customer.currency_code, customer.status FROM customer`, loginCustomerId);
  return {
    name: cust[0]?.customer?.descriptiveName as string | undefined,
    currency: cust[0]?.customer?.currencyCode as string | undefined,
    accountStatus: cust[0]?.customer?.status as string | undefined,
    paymentIssue: null as string | null, // a API não expõe falhas de pagamento de forma confiável; tratado via ausência de entrega
    activeCampaigns: camps.map((c: any) => ({ id: String(c.campaign.id), name: c.campaign.name, status: c.campaign.status, dailyBudget: c.campaignBudget?.amountMicros ? Number(c.campaignBudget.amountMicros) / 1e6 : null })),
    disapprovedAds: disapproved.map((d: any) => ({ id: String(d.adGroupAd.ad.id), name: d.adGroupAd.ad.name || `Anúncio ${d.adGroupAd.ad.id}`, campaignId: String(d.campaign.id) })),
  };
}

// ---------- Google Drive ----------
export type DriveFile = { id: string; name: string; mimeType: string; modifiedTime: string; webViewLink: string; parents?: string[] };

export async function driveSearch(refreshToken: string, q: string, pageSize = 20): Promise<DriveFile[]> {
  const token = await accessToken(refreshToken);
  const u = new URL("https://www.googleapis.com/drive/v3/files");
  u.searchParams.set("q", q);
  u.searchParams.set("pageSize", String(pageSize));
  u.searchParams.set("orderBy", "modifiedTime desc");
  u.searchParams.set("supportsAllDrives", "true");
  u.searchParams.set("includeItemsFromAllDrives", "true");
  u.searchParams.set("fields", "files(id,name,mimeType,modifiedTime,webViewLink,parents)");
  const r = await http<{ files: DriveFile[] }>("Google Drive", u.toString(), { headers: { Authorization: `Bearer ${token}` } });
  return r.files ?? [];
}

export async function driveReadText(refreshToken: string, file: Pick<DriveFile, "id" | "mimeType">): Promise<string> {
  const token = await accessToken(refreshToken);
  const h = { headers: { Authorization: `Bearer ${token}` } };
  if (file.mimeType === "application/vnd.google-apps.document")
    return http<string>("Google Drive", `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=text/plain`, h);
  if (file.mimeType.startsWith("text/"))
    return http<string>("Google Drive", `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, h);
  return ""; // PDFs/DOCX: leitura completa prevista na Fase 4
}

export function folderIdFromUrl(url?: string | null) {
  return url?.match(/folders\/([a-zA-Z0-9_-]+)/)?.[1] ?? null;
}
