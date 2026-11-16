import { getDb } from "@/db";
(async () => { await getDb(); console.log("Migrações aplicadas."); process.exit(0); })().catch((e) => { console.error(e); process.exit(1); });
