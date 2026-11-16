import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { getIntegration } from "@/lib/integrations/store";
import { PageHeader } from "@/components/ui";
import { Assistant } from "@/components/assistant";

export default async function AssistantPage() {
  const u = await requireUser();
  const db = await getDb();
  const clients = await db.select({ id: schema.clients.id, name: schema.clients.name, isDemo: schema.clients.isDemo }).from(schema.clients).where(eq(schema.clients.userId, u.id)).orderBy(schema.clients.name);
  const ai = (await getIntegration(u.id, "anthropic"))?.status === "connected" || !!process.env.ANTHROPIC_API_KEY;
  return (<><PageHeader title="Assistente de Clientes" subtitle="Cole a dúvida do cliente e receba uma resposta clara, fundamentada nos dados disponíveis." /><Assistant clients={clients} aiReady={ai} /></>);
}
