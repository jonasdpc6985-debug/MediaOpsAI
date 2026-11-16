import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SESSION_COOKIE, verifySession } from "./session";

export async function currentUserId(): Promise<string | null> {
  await getDb(); // garante que as chaves geradas automaticamente já foram carregadas
  const c = await cookies();
  return verifySession(c.get(SESSION_COOKIE)?.value);
}

export async function requireUser() {
  const id = await currentUserId();
  if (!id) redirect("/login");
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  if (!u) redirect("/login");
  return u;
}
