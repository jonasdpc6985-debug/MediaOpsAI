import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { decryptJson, encryptJson } from "@/lib/crypto";

export type Provider = "meta" | "google" | "clickup" | "anthropic";

export type Creds = {
  meta: { accessToken: string };
  google: { refreshToken: string; loginCustomerId?: string };
  clickup: { token: string };
  anthropic: { apiKey: string };
};

export async function getIntegration(userId: string, provider: Provider) {
  const db = await getDb();
  const [row] = await db.select().from(schema.integrations)
    .where(and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, provider)));
  return row ?? null;
}

export async function getCreds<P extends Provider>(userId: string, provider: P): Promise<Creds[P] | null> {
  const row = await getIntegration(userId, provider);
  if (!row?.credentialsEnc || row.status === "disconnected") return null;
  return decryptJson<Creds[P]>(row.credentialsEnc);
}

export async function saveIntegration<P extends Provider>(userId: string, provider: P, creds: Creds[P] | null, patch: {
  status: string; meta?: Record<string, unknown>; lastError?: string | null; expiresAt?: Date | null;
}) {
  const db = await getDb();
  const existing = await getIntegration(userId, provider);
  const values = {
    status: patch.status,
    credentialsEnc: creds ? encryptJson(creds) : existing?.credentialsEnc ?? null,
    meta: { ...(existing?.meta ?? {}), ...(patch.meta ?? {}) },
    lastTestedAt: new Date(),
    lastError: patch.lastError ?? null,
    expiresAt: patch.expiresAt === undefined ? existing?.expiresAt ?? null : patch.expiresAt,
  };
  if (existing) await db.update(schema.integrations).set(values).where(eq(schema.integrations.id, existing.id));
  else await db.insert(schema.integrations).values({ userId, provider, ...values });
}

export async function disconnect(userId: string, provider: Provider) {
  const db = await getDb();
  await db.update(schema.integrations).set({ status: "disconnected", credentialsEnc: null, lastError: null, meta: {} })
    .where(and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, provider)));
}

export async function markError(userId: string, provider: Provider, err: string) {
  const db = await getDb();
  await db.update(schema.integrations).set({ status: "error", lastError: err, lastTestedAt: new Date() })
    .where(and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, provider)));
}
