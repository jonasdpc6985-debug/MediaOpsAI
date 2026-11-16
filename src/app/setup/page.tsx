import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { AuthShell } from "@/components/auth-shell";
import { SetupForm } from "@/components/auth-forms";
export const dynamic = "force-dynamic";

export default async function Setup() {
  const db = await getDb();
  const [{ c }] = await db.select({ c: sql<number>`count(*)::int` }).from(schema.users);
  if (c > 0) redirect("/login");
  return <AuthShell title="Configuração inicial" subtitle="Crie o acesso do administrador. A senha é armazenada com bcrypt."><SetupForm /></AuthShell>;
}
