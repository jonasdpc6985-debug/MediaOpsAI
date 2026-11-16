/** Carrega dados de DEMONSTRAÇÃO para o primeiro usuário: npm run seed:demo */
import { getDb, schema } from "@/db";
import { seedDemo } from "@/lib/services/demo";
(async () => {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).limit(1);
  if (!u) throw new Error("Crie o usuário em /setup primeiro.");
  await seedDemo(u.id);
  console.log("Dados de demonstração carregados.");
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
