/** Executa a rotina diária manualmente para todos os usuários: npm run routine:run */
import { getDb, schema } from "@/db";
import { runDailyRoutine } from "@/lib/services/routine";
import { summaryToText } from "@/lib/domain/summary";
(async () => {
  const db = await getDb();
  for (const u of await db.select().from(schema.users)) {
    const r = await runDailyRoutine(u.id, { force: true });
    console.log(r.skipped ? r.reason : summaryToText(r.summary));
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
