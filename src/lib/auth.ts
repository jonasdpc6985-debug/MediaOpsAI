import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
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

/** Dono da conta = o primeiro acesso criado (na configuração inicial). Só ele gerencia usuários. */
export async function ownerId(): Promise<string | null> {
  const db = await getDb();
  const [o] = await db.select({ id: schema.users.id }).from(schema.users).orderBy(asc(schema.users.createdAt)).limit(1);
  return o?.id ?? null;
}

export async function requireOwner() {
  const u = await requireUser();
  if ((await ownerId()) !== u.id) throw new Error("Só o dono da conta pode gerenciar usuários.");
  return u;
}
