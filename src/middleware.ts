import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/setup", "/api/webhooks", "/api/cron", "/api/health", "/brand/", "/icon.svg"];
const SESSION_COOKIE = "mo_session";

/** Barreira rápida: sem cookie de sessão → login. A assinatura é verificada no servidor (requireUser). */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (!req.cookies.get(SESSION_COOKIE)?.value) {
    const url = req.nextUrl.clone(); url.pathname = "/login"; url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
