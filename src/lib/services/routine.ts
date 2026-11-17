/** Rotina diária (08h00) e verificação intradiária de eventos críticos. Idempotente por run_key. */
import { and, eq, sql } from "drizzle-orm";
import { getDb, getRaw, schema } from "@/db";
import { localParts } from "@/lib/domain/dates";
import { buildSummary, summaryToText } from "@/lib/domain/summary";
import { getSettings, latestDailyRun, logActivity, notify } from "./core";
import { syncAll } from "./sync";
import { runAudit } from "./audit-run";
import { syncClickup, tasksSince } from "./clickup-sync";
import { createTaskForFinding } from "./task-creator";
import { requestApproval } from "./approvals";
import { runTrackingChecks } from "./tracking";

async function claim(userId: string, kind: string, runKey: string, force: boolean) {
  const raw = await getRaw();
  if (force) await raw.query(`DELETE FROM routine_runs WHERE run_key = $1 AND status <> 'running'`, [runKey]);
  const r = await raw.query(`INSERT INTO routine_runs (user_id, kind, run_key) VALUES ($1,$2,$3) ON CONFLICT (run_key) DO NOTHING RETURNING id`, [userId, kind, runKey]);
  return r.rows[0]?.id as string | undefined;
}

export async function runDailyRoutine(userId: string, opts: { force?: boolean } = {}) {
  const st = await getSettings(userId);
  const lp = localParts(new Date(), st.timezone);
  const runKey = `daily:${userId}:${lp.date}`;
  const prev = await latestDailyRun(userId);
  const runId = await claim(userId, "daily", runKey, !!opts.force);
  if (!runId) return { skipped: true as const, reason: "Rotina de hoje já executada ou em execução." };
  const db = await getDb();
  await logActivity({ userId, actor: "system", action: "routine.daily_started", details: { runKey } });
  try {
    const sync = await syncAll(userId, st.timezone);
    const audit = await runAudit(userId);
    const cu = await syncClickup(userId);
    // Rastreamento (Fase 6): falha aqui não derruba a rotina.
    await runTrackingChecks(userId).catch((e) => logActivity({ userId, actor: "system", action: "tracking.failed", details: { error: String(e) } }));
    const since = prev?.startedAt ?? new Date(Date.now() - 24 * 3600e3);
    const newTasks = cu.status === "ok" ? (await tasksSince(userId, since)).length : 0;

    // Tarefas automáticas (críticos/altos) e solicitações de aprovação (oportunidades).
    if (st.autoCreateTasks && cu.status === "ok") {
      for (const it of audit.items.filter((i) => (i.severity === "critical" || i.severity === "high") && !i.isDemo)) {
        await createTaskForFinding(userId, it.findingId).catch((e) => logActivity({ userId, actor: "system", action: "clickup.task_failed", clientId: it.clientId, details: { error: String(e) } }));
      }
    }
    for (const it of audit.items.filter((i) => i.draft.suggestedApproval)) {
      const s = it.draft.suggestedApproval!;
      await requestApproval(userId, { clientId: it.clientId, adAccountId: it.accountId, findingId: it.findingId, actionType: s.actionType, payload: s.payload,
        what: s.impact, why: it.what, impact: s.impact, risks: s.risks });
    }

    const summary = buildSummary({
      generatedAt: new Date(), localTime: `${String(lp.hour).padStart(2, "0")}:${String(lp.minute).padStart(2, "0")}`, accountsChecked: sync.length,
      accountsFailed: sync.filter((s) => !s.ok).map((s) => ({ name: s.name, error: s.error ?? "" })),
      items: audit.items, newTasks, clickupStatus: cu.status,
    });
    await db.update(schema.routineRuns).set({ status: "done", finishedAt: new Date(), summary }).where(eq(schema.routineRuns.id, runId));
    await notify(userId, { kind: "summary", severity: "low", title: "Resumo do dia disponível", body: summaryToText(summary), link: "/", fingerprint: `summary:${lp.date}`, force: !!opts.force });
    await logActivity({ userId, actor: "system", action: "routine.daily_done", details: { accounts: sync.length, problems: summary.problems } });
    return { skipped: false as const, summary };
  } catch (e) {
    const msg = (e as Error).message;
    await db.update(schema.routineRuns).set({ status: "failed", finishedAt: new Date(), error: msg }).where(eq(schema.routineRuns.id, runId));
    await notify(userId, { kind: "integration", severity: "high", title: "Falha na rotina diária", body: msg, link: "/historico", fingerprint: `routine_fail:${lp.date}` });
    throw e;
  }
}

const CRITICAL_TYPES = ["no_delivery", "disapproved_ads", "payment_issue", "spend_spike", "budget_pacing_over", "conversion_drop"];

export async function runIntraday(userId: string) {
  const st = await getSettings(userId);
  const lp = localParts(new Date(), st.timezone);
  const slot = Math.floor((lp.hour * 60 + lp.minute) / Math.max(15, st.intradayIntervalMin));
  const runId = await claim(userId, "intraday", `intraday:${userId}:${lp.date}:${slot}`, false);
  if (!runId) return { skipped: true };
  const db = await getDb();
  try {
    const sync = await syncAll(userId, st.timezone);
    await runAudit(userId, { notifyTypes: CRITICAL_TYPES });
    for (const f of sync.filter((s) => !s.ok)) {
      await notify(userId, { kind: "integration", severity: "medium", title: `Falha na coleta: ${f.name}`, body: f.error ?? "", link: "/contas", fingerprint: `syncfail:${f.accountId}` });
    }
    await db.update(schema.routineRuns).set({ status: "done", finishedAt: new Date() }).where(eq(schema.routineRuns.id, runId));
    return { skipped: false };
  } catch (e) {
    await db.update(schema.routineRuns).set({ status: "failed", finishedAt: new Date(), error: (e as Error).message }).where(eq(schema.routineRuns.id, runId));
    throw e;
  }
}

/** Decide, a cada minuto, o que deve rodar para cada usuário. */
export async function tick(now = new Date()) {
  const db = await getDb();
  const users = await db.select({ id: schema.users.id }).from(schema.users);
  for (const u of users) {
    const st = await getSettings(u.id);
    const lp = localParts(now, st.timezone);
    const isDay = st.routineDays.includes(lp.weekday) && !st.holidays.includes(lp.date);
    const hhmm = `${String(lp.hour).padStart(2, "0")}:${String(lp.minute).padStart(2, "0")}`;
    if (isDay && hhmm >= st.routineTime) {
      await runDailyRoutine(u.id).catch((e) => console.error("[routine]", e));
    }
    const minutes = lp.hour * 60 + lp.minute;
    if (isDay && hhmm > st.routineTime && hhmm <= st.workdayEnd && minutes % Math.max(15, st.intradayIntervalMin) === 0) {
      await runIntraday(u.id).catch((e) => console.error("[intraday]", e));
    }
    if (minutes % Math.max(5, st.clickupPollMin) === 0) await syncClickup(u.id).catch((e) => console.error("[clickup]", e));
  }
}

export async function staleRunning() {
  // Execuções "running" com mais de 2h são marcadas como falha (processo reiniciado no meio).
  const db = await getDb();
  await db.update(schema.routineRuns).set({ status: "failed", error: "Interrompida (reinício do servidor)", finishedAt: new Date() })
    .where(and(eq(schema.routineRuns.status, "running"), sql`${schema.routineRuns.startedAt} < now() - interval '2 hours'`));
}
