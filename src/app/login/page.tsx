import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/components/auth-forms";
export const dynamic = "force-dynamic";

export default async function Login() {
  const db = await getDb();
  const [{ c }] = await db.select({ c: sql<number>`count(*)::int` }).from(schema.users);
  if (c === 0) redirect("/setup");
  return <AuthShell title="Entrar" subtitle="Acesse sua central de mídia paga."><LoginForm /></AuthShell>;
}
