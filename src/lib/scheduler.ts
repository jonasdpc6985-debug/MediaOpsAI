import cron from "node-cron";
import { tick, staleRunning } from "@/lib/services/routine";

const g = globalThis as unknown as { __mo_sched?: boolean; __mo_busy?: boolean };

/** Agendador interno: roda dentro do processo do servidor (next start). Idempotente por run_key no banco. */
export function startScheduler() {
  if (g.__mo_sched) return;
  g.__mo_sched = true;
  staleRunning().catch(() => {});
  cron.schedule("* * * * *", async () => {
    if (g.__mo_busy) return; // evita sobreposição de execuções longas
    g.__mo_busy = true;
    try { await tick(); } catch (e) { console.error("[scheduler]", e); } finally { g.__mo_busy = false; }
  });
  console.log("[MediaOps] Agendador iniciado (verificação a cada minuto).");
}
