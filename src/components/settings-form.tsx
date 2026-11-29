"use client";
import { useActionState } from "react";
import { saveSettingsAction } from "@/app/actions";
import { Submit, Feedback } from "./forms";
import type { Settings } from "@/db/schema";

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function SettingsForm({ s }: { s: Settings }) {
  const [st, a] = useActionState(saveSettingsAction, null);
  const t = { cpaTolerancePct: 20, minConversions: 10, frequencyMax: 3.5, ctrDropPct: 30, spendSpikeMultiplier: 1.8, budgetAlertPct: 90, ...s.thresholds };
  const N = (name: string, label: string, v: number | string, hint?: string) => (
    <div><label className="label">{label}</label><input name={name} defaultValue={v} className="input" inputMode="decimal" />{hint && <p className="text-[11px] text-ink-mute mt-1">{hint}</p>}</div>
  );
  return (
    <form action={a} className="space-y-8">
      <section>
        <h3 className="text-sm font-semibold mb-3">Rotina e expediente</h3>
        <div className="grid gap-4 md:grid-cols-4">
          <div><label className="label">Fuso horário</label><input name="timezone" defaultValue={s.timezone} className="input" /></div>
          <div><label className="label">Início da rotina</label><input name="routineTime" type="time" defaultValue={s.routineTime} className="input" /></div>
          <div><label className="label">Fim do expediente</label><input name="workdayEnd" type="time" defaultValue={s.workdayEnd} className="input" /></div>
          {N("intradayIntervalMin", "Alertas intradiários a cada (min)", s.intradayIntervalMin)}
        </div>
        <div className="mt-4"><label className="label">Dias da rotina</label>
          <div className="flex flex-wrap gap-2">{DAYS.map((d, i) => <label key={i} className="flex items-center gap-1.5 rounded-lg border border-surface-line bg-surface-deep px-3 py-1.5 text-sm"><input type="checkbox" name="routineDays" value={i} defaultChecked={s.routineDays.includes(i)} />{d}</label>)}</div></div>
        <div className="mt-4"><label className="label">Feriados (AAAA-MM-DD, separados por vírgula)</label><textarea name="holidays" rows={2} defaultValue={s.holidays.join(", ")} className="input" placeholder="2026-12-25, 2027-01-01" /></div>
      </section>
      <section>
        <h3 className="text-sm font-semibold mb-3">Tarefas no ClickUp</h3>
        <div className="grid gap-4 md:grid-cols-4">
          <div><label className="label">Lista padrão (ID)</label><input name="clickupDefaultListId" defaultValue={s.clickupDefaultListId ?? ""} className="input" /><p className="text-[11px] text-ink-mute mt-1">Usada quando o cliente não tem lista própria.</p></div>
          {N("dueModerate", "Prazo tarefa moderada (dias úteis)", s.dueDays.moderate)}
          {N("dueComplex", "Prazo tarefa complexa (dias úteis)", s.dueDays.complex, "Simples = mesmo dia útil; após 12h00 soma 1 dia útil.")}
          {N("clickupPollMin", "Consulta ao ClickUp a cada (min)", s.clickupPollMin)}
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" name="autoCreateTasks" defaultChecked={s.autoCreateTasks} />Criar tarefas automaticamente para problemas urgentes e de prioridade alta (com controle de duplicidade)</label>
      </section>
      <section>
        <h3 className="text-sm font-semibold mb-3">Limites de alerta</h3>
        <div className="grid gap-4 md:grid-cols-3">
          {N("cpaTolerancePct", "Tolerância sobre a meta de CPA/CPL (%)", t.cpaTolerancePct)}
          {N("minConversions", "Amostra mínima de conversões", t.minConversions, "Abaixo disso, nada de recomendações de pausar/escalar.")}
          {N("frequencyMax", "Frequência máxima (7 dias)", t.frequencyMax)}
          {N("ctrDropPct", "Queda de CTR de link para alerta (%)", t.ctrDropPct)}
          {N("spendSpikeMultiplier", "Gasto anormal (× média diária)", t.spendSpikeMultiplier)}
          {N("budgetAlertPct", "Alerta de orçamento usado (%)", t.budgetAlertPct)}
        </div>
      </section>
      <section>
        <h3 className="text-sm font-semibold mb-3">Notificações externas</h3>
        <div className="max-w-xl"><label className="label">Webhook (Slack, Discord, n8n, Make…)</label><input name="notifyWebhookUrl" defaultValue={s.notifyWebhookUrl ?? ""} className="input" placeholder="https://hooks.slack.com/…" />
          <p className="text-[11px] text-ink-mute mt-1">Recebe o resumo diário e os alertas. Notificações no app são sempre mantidas.</p></div>
      </section>
      <div className="flex items-center gap-3"><Submit>Salvar configurações</Submit><Feedback state={st} /></div>
    </form>
  );
}
