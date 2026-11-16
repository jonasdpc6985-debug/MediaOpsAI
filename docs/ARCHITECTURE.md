# MediaOps AI — Arquitetura

## Visão geral

```
                ┌──────────────── Next.js 15 (um processo) ────────────────┐
 Navegador ───► │  App Router (React 19, Tailwind)  ·  Server Actions       │
                │  Middleware (sessão JWT HS256, cookie httpOnly)            │
                │                                                            │
                │  Domínio (puro, testado)        Serviços                   │
                │  ├ audit.ts   regras            ├ sync.ts      coleta      │
                │  ├ dates.ts   prazos/fuso       ├ audit-run.ts diagnósticos│
                │  ├ matching.ts cliente/ação     ├ routine.ts   08h00/tick  │
                │  ├ summary.ts resumo            ├ clickup-sync.ts          │
                │  └ task-builder.ts              ├ task-context.ts playbook │
                │                                 ├ task-creator.ts prazos   │
                │  Integrações (clientes HTTP     ├ approvals.ts             │
                │  com retry/backoff/429)         └ assistant.ts  Claude     │
                │  meta · google(Ads+Drive) · clickup · claude               │
                │                                                            │
                │  Agendador interno (node-cron, 1/min) ──► tick()           │
                └───────────────┬───────────────────────────────┬────────────┘
                                │                               │
                    PGlite (./data) ou PostgreSQL       /api/cron/tick (cron externo)
                                                        /api/webhooks/clickup (HMAC)
```

**Por que um processo só:** com 40–100 contas, a coleta diária leva minutos e cabe num processo Node com concorrência limitada (4 contas por vez). Evita Redis/filas externas no dia 1. A idempotência fica no banco (`routine_runs.run_key` único), então trocar por workers separados ou BullMQ depois não muda o domínio.

**Por que PGlite por padrão:** é PostgreSQL de verdade (WASM) — mesmo SQL de produção, zero instalação. Com `DATABASE_URL`, o mesmo código usa `pg` (Supabase/Postgres gerenciado).

## Fluxo da rotina diária

1. `tick()` a cada minuto verifica, por usuário, fuso/dias/feriados. Às 08h00 (ou na primeira verificação após esse horário, caso o servidor estivesse fora) reserva `daily:<user>:<data>`.
2. `syncAll` → Meta Insights (nível campanha, `time_increment=1`, atribuição da conta) + snapshot (status, pagamento, campanhas ativas, anúncios reprovados); Google Ads via GAQL. Primeira coleta 35 dias; depois 7 dias (as plataformas revisam dias recentes). Upsert por `(conta, data, campanha)`.
3. `runAudit` → regras puras; achados persistidos por `fingerprint`; achados que somem viram “resolvido”; notificação só quando `shouldNotify` permite.
4. `syncClickup` → tarefas abertas atribuídas ao ID do usuário; matching de cliente; novas tarefas contadas desde a última rotina.
5. Tarefas automáticas para problemas urgentes/altos (com deduplicação) e solicitações de aprovação para oportunidades.
6. Resumo salvo com horário real de conclusão + notificação (app e webhook).

Intradiário: a cada N minutos no expediente, coleta + auditoria notificando apenas tipos críticos (sem entrega, reprovação, pagamento, gasto anormal, orçamento, queda de conversão). Falhas de coleta geram alerta próprio.

## Banco (principais tabelas)

| Tabela | Conteúdo |
|---|---|
| users, settings | acesso; fuso, horário, dias, feriados, prazos, limites, webhook, lista padrão do ClickUp |
| integrations | provedor, status, **credenciais criptografadas**, metadados (ID do usuário ClickUp, workspace, webhook) |
| clients | nome oficial, apelidos, links, pasta Drive, playbook, lista ClickUp |
| ad_accounts | plataforma, ID externo, objetivo, orçamento, meta (CPA/CPL/ROAS), status de coleta |
| metrics_daily | métricas diárias por campanha (investimento, impressões, alcance, cliques no link, LPV, leads, leads qualificados, checkouts, compras, receita atribuída) |
| account_snapshots | status da conta, pendência de pagamento, campanhas ativas, anúncios reprovados |
| findings | diagnósticos com evidência, confiança, risco, ciclo aberto→resolvido/dispensado, vínculo com tarefa |
| clickup_tasks | cache das tarefas, cliente identificado, candidatos, contexto preparado |
| approvals | ação proposta, justificativa, impacto, riscos, decisão e resultado |
| notifications, activity_log, routine_runs, assistant_answers | alertas, auditoria (sistema/usuário/externo), execuções, respostas |

Segregação: toda consulta parte de `user_id` → `clients` → contas; nenhuma consulta cruza clientes.

## Segurança

- Tokens: AES-256-GCM com `ENCRYPTION_KEY`; nunca retornam à interface.
- Senhas: bcrypt (custo 12). Sessão: JWT assinado, cookie httpOnly/SameSite=Lax/Secure em produção.
- Webhook ClickUp validado por HMAC-SHA256 (`X-Signature`); `/api/cron/tick` exige `CRON_SECRET` (comparação em tempo constante).
- OAuth Google com `state` anti-CSRF e escopos mínimos (`adwords`, `drive.readonly`).
- Ações que alteram campanhas só via `approvals.decide` após “Aprovar”; contas de demonstração nunca chamam APIs.

## Próximas fases (ordem)

4. Planos de mídia / matriz criativa / copys — usa `task-context` (playbook já localizado) + Claude com saída estruturada; página editável + PDF; anexo na tarefa.
5. Relatórios 16:9 — gerador HTML 1920×1080 → PDF/PNG (Chromium headless) e PPTX (pptxgenjs).
6. Rastreamento — GTM API (workspaces, tags, triggers, publicação com aprovação), GA4 Admin, Meta dataset/CAPI, checklist de validação.
7. Agente desktop — app Electron/Tauri com Playwright, pareamento por token, registro de ações e botão de parada.
8. CRM (Kommo/HubSpot) → `qualified_leads`, recomendações por qualidade, previsões com incerteza.
