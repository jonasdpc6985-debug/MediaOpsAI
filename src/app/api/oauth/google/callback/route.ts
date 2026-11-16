import { cookies } from "next/headers";
import { exchangeCode, listAccessibleCustomers } from "@/lib/integrations/google";
import { saveIntegration } from "@/lib/integrations/store";
import { currentUserId } from "@/lib/auth";
import { logActivity } from "@/lib/services/core";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const userId = await currentUserId();
  const app = process.env.APP_URL;
  if (!userId) return Response.redirect(`${app}/login`);
  const u = new URL(req.url);
  const state = (await cookies()).get("g_oauth_state")?.value;
  if (!state || state !== u.searchParams.get("state")) return Response.redirect(`${app}/integracoes?erro=${encodeURIComponent("Estado OAuth inválido. Tente novamente.")}`);
  const code = u.searchParams.get("code");
  if (!code) return Response.redirect(`${app}/integracoes?erro=${encodeURIComponent(u.searchParams.get("error") ?? "Autorização cancelada")}`);
  try {
    const tok = await exchangeCode(code, `${app}/api/oauth/google/callback`);
    if (!tok.refresh_token) throw new Error("O Google não retornou refresh token. Remova o acesso do app em myaccount.google.com/permissions e conecte de novo.");
    let customers: string[] = [];
    let adsError: string | null = null;
    try { customers = await listAccessibleCustomers(tok.refresh_token); } catch (e) { adsError = (e as Error).message; }
    await saveIntegration(userId, "google", { refreshToken: tok.refresh_token }, {
      status: "connected", meta: { scopes: tok.scope, accessibleCustomers: customers, adsError }, lastError: adsError,
    });
    await logActivity({ userId, actor: "user", action: "integration.connected", details: { provider: "google" } });
    return Response.redirect(`${app}/integracoes?ok=google`);
  } catch (e) {
    return Response.redirect(`${app}/integracoes?erro=${encodeURIComponent((e as Error).message)}`);
  }
}
