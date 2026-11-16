import fs from "node:fs";
import path from "node:path";
import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;

type Raw = { exec: (sql: string) => Promise<void>; query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

const g = globalThis as unknown as { __mo_db?: Promise<{ db: DB; raw: Raw }> };

async function create(): Promise<{ db: DB; raw: Raw }> {
  const url = process.env.DATABASE_URL;
  if (url && url.startsWith("postgres")) {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: url, max: 5, ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false } });
    const raw: Raw = {
      exec: async (sql) => { await pool.query(sql); },
      query: async (sql, params) => pool.query(sql, params as any[]),
    };
    const db = drizzlePg(pool, { schema });
    await migrate(raw);
    return { db, raw };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR || path.join(process.cwd(), "data", "pglite");
  if (dir !== "memory://") fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const raw: Raw = {
    exec: async (sql) => { await client.exec(sql); },
    query: async (sql, params) => client.query(sql, params as any[]),
  };
  const db = drizzlePglite(client, { schema }) as unknown as DB;
  await migrate(raw);
  return { db, raw };
}

/** Se ENCRYPTION_KEY/SESSION_SECRET não vierem do ambiente, gera uma vez e guarda no banco. */
async function ensureSecrets(raw: Raw) {
  const crypto = await import("node:crypto");
  const want: Record<string, () => string> = {
    ENCRYPTION_KEY: () => crypto.randomBytes(32).toString("base64"),
    SESSION_SECRET: () => crypto.randomBytes(32).toString("hex"),
  };
  for (const [name, gen] of Object.entries(want)) {
    if (process.env[name]) continue;
    await raw.query(`INSERT INTO app_secrets (name, value) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING`, [name, gen()]);
    const r = await raw.query(`SELECT value FROM app_secrets WHERE name = $1`, [name]);
    process.env[name] = r.rows[0].value;
  }
}

async function migrate(raw: Raw) {
  await raw.exec(`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const dir = path.join(process.cwd(), "src", "db", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const done = new Set((await raw.query(`SELECT name FROM _migrations`)).rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    await raw.exec(fs.readFileSync(path.join(dir, f), "utf8"));
    await raw.query(`INSERT INTO _migrations (name) VALUES ($1)`, [f]);
  }
  await ensureSecrets(raw);
}

export async function getDb(): Promise<DB> {
  if (!g.__mo_db) g.__mo_db = create();
  return (await g.__mo_db).db;
}

export async function getRaw(): Promise<Raw> {
  if (!g.__mo_db) g.__mo_db = create();
  return (await g.__mo_db).raw;
}

export { schema };
