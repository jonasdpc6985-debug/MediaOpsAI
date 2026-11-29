import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { auditAccount, shouldNotify, type FindingDraft, type Severity } from "@/lib/domain/audit";
import { addDays, localParts } from "@/lib/domain/dates";
import type { SummaryItem } from "@/lib/domain/summary";
import { getSettings, logActivity, notify } from "./core";
import { metricsFor, userAccounts } from "./sync";

export type AuditOutcome = { items: (SummaryItem & { findingId: string; draft: FindingDraft; clientId: string; accountId: string })[]; accounts: number };

/** Executa a auditoria para todas as contas (ou um subconjunto), persiste achados e dispara alertas sem repetição. */
export async function runAudit(userId: string, opts: { accountIds?: string[]; notifyTypes?: string[]; intraday?: boolean } = {}): Promise<AuditOutcome> {
  const db = await getDb();
  const st = await getSettings(userId);
  const now = new Date();
  const lp = localParts(now, st.timezone);
  const today = lp.date;
  const accs = (await userAccounts(userId)).filter((r) => !opts.accountIds || opts.accountIds.includes(r.a.id))
    .filter((r) => r.a.isDemo || !r.a.lastSyncError || r.a.lastSyncAt); // não audita conta que nunca coletou com sucesso
  const metrics = await metricsFor(accs.map((r) => r.a.id), addDays(today, -40));
  const out: AuditOutcome["items"] = [];

  for (const { a, c } of accs) {
    const [snap] = await db.select().from(schema.accountSnapshots).where(eq(schema.accountSnapshots.adAccountId, a.id))
      .orderBy(desc(schema.accountSnapshots.capturedAt)).limit(1);
    const rows = metrics.filter((m) => m.adAccountId === a.id).map((m) => ({ ...m, date: String(m.date) }));
    const drafts = auditAccount({
      account: { id: a.id, clientName: c.name, name: a.name, platform: a.platform, objective: a.objective, goalType: a.goalType ?? null,
        goalValue: a.goalValue, monthlyBudget: a.monthlyBudget, currency: a.currency },
      rows, today, thresholds: st.thresholds, nowHour: lp.hour,
      snapshot: snap ? { accountStatus: snap.accountStatus, paymentIssue: snap.paymentIssue, disapprovedAds: snap.disapprovedAds, activeCampaigns: snap.activeCampaigns } : null,
    });

    const open = await db.select().from(schema.findings).where(and(eq(schema.findings.adAccountId, a.id), eq(schema.findings.status, "open")));
    const seen = new Set<string>();
    for (const d of drafts) {
      seen.add(d.fingerprint);
      const prev = open.find((f) => f.fingerprint === d.fingerprint);
      let id: string;
      let notifiedAt: Date | null = null, notifiedSeverity: string | null = null;
      if (prev) {
        id = prev.id; notifiedAt = prev.notifiedAt; notifiedSeverity = prev.notifiedSeverity;
        await db.update(schema.findings).set({ severity: d.severity, title: d.title, what: d.what, action: d.action, evidence: d.evidence,
          confidence: d.confidence, risk: d.risk, lastSeen: now }).where(eq(schema.findings.id, prev.id));
      } else {
        const [ins] = await db.insert(schema.findings).values({ userId, adAccountId: a.id, clientId: c.id, fingerprint: d.fingerprint, type: d.type,
          severity: d.severity, title: d.title, what: d.what, action: d.action, evidence: d.evidence, confidence: d.confidence, risk: d.risk,
          isDemo: a.isDemo }).returning({ id: schema.findings.id });
        id = ins.id;
      }
      const allowType = !opts.notifyTypes || opts.notifyTypes.includes(d.type);
      if (allowType && shouldNotify({ severity: d.severity as Severity, notifiedAt, notifiedSeverity }, now)) {
        await notify(userId, { kind: "finding", severity: d.severity, title: `${c.name}: ${d.title}`, body: `${d.what} → ${d.action}`,
          link: `/auditoria?f=${id}`, fingerprint: `finding:${d.fingerprint}:${d.severity}` });
        await db.update(schema.findings).set({ notifiedAt: now, notifiedSeverity: d.severity }).where(eq(schema.findings.id, id));
      }
      out.push({ clientName: c.name, accountName: a.name, severity: d.severity, title: d.title, what: d.what, action: d.action,
        findingId: id, draft: d, clientId: c.id, accountId: a.id, isDemo: a.isDemo });
    }
    // Problemas que deixaram de ocorrer são marcados como resolvidos.
    const gone = open.filter((f) => !seen.has(f.fingerprint)).map((f) => f.id);
    if (gone.length) {
      await db.update(schema.findings).set({ status: "resolved", lastSeen: now }).where(inArray(schema.findings.id, gone));
      await logActivity({ userId, actor: "system", action: "findings.resolved", clientId: c.id, entity: a.id, details: { count: gone.length } });
    }
  }
  return { items: out, accounts: accs.length };
}
