import { cookies } from "next/headers";
import crypto from "node:crypto";
import { authUrl } from "@/lib/integrations/google";
import { currentUserId } from "@/lib/auth";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await currentUserId())) return new Response("unauthorized", { status: 401 });
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET)
    return Response.redirect(`${process.env.APP_URL}/integracoes?erro=${encodeURIComponent("Configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no .env")}`);
  const state = crypto.randomBytes(16).toString("hex");
  (await cookies()).set("g_oauth_state", state, { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" });
  return Response.redirect(authUrl(state, `${process.env.APP_URL}/api/oauth/google/callback`));
}
