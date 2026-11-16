# MediaOps AI — Central Inteligente de Mídia Paga

Copiloto operacional para gestão de dezenas de contas de anúncios: coleta Meta/Google Ads, audita, prioriza, lê e cria tarefas no ClickUp, localiza playbooks e responde dúvidas de clientes.

## Status desta versão (v0.1 — Fases 1, 2 e 3)

| Módulo | Situação |
|---|---|
| Autenticação, clientes (com apelidos), contas, configurações | ✅ Funcional |
| Integrações: Meta, Google Ads + Drive (OAuth), ClickUp, Claude API | ✅ Funcional — depende das suas credenciais |
| Coleta de métricas Meta Marketing API (insights diários por campanha, status, reprovações, pagamento) | ✅ |
| Coleta Google Ads API (GAQL via REST: custo, impressões, cliques, conversões, reprovações) | ✅ (requer developer token) |
| Auditoria (14 regras com amostra mínima, evidências, confiança e risco) | ✅ |
| Rotina 08h00 (dias/feriados/fuso configuráveis), alertas intradiários sem repetição, resumo executivo | ✅ |
| Notificações no app + webhook (Slack/Discord/n8n/Make) | ✅ |
| ClickUp: leitura das tarefas atribuídas ao seu **ID**, identificação de cliente/atividade, confirmação em caso de ambiguidade | ✅ |
| ClickUp: leitura de descrição, comentários, subtarefas, anexos + busca de playbook (cadastro, anexos, lista do cliente, Docs ClickUp, Google Drive) | ✅ |
| ClickUp: criação de tarefas “Cliente - Ação” com descrição completa, prazo (regra do meio-dia, dias úteis, feriados) e controle de duplicidade | ✅ |
| Aprovações (Aprovar/Rejeitar/Editar) e execução na Meta (orçamento diário, pausar/ativar) | ✅ |
| Assistente de clientes (resposta ao cliente + análise interna, só com dados reais) | ✅ (requer Claude API) |
| Controle de investimento (planejado, realizado, média, projeção, desvio) | ✅ |
| Busca global e histórico (sistema / você / externo) | ✅ |
| Planos de mídia, matriz criativa e copys | ⏳ Fase 4 |
| Relatórios 16:9 (PDF/PPTX/PNG) | ⏳ Fase 5 |
| Rastreamento (GTM/GA4/Pixel/CAPI) | ⏳ Fase 6 |
| Agente desktop | ⏳ Fase 7 |
| CRM / qualidade de leads | ⏳ Fase 8 (a regra de leads qualificados já existe e ativa quando houver dado) |

Módulos não implementados aparecem no menu com selo “Fase X”, sem botões decorativos.

## Rodar agora (local)

Requisitos: Node 20+.

```bash
npm install
cp .env.example .env
# gere as chaves:
node -e "console.log('ENCRYPTION_KEY='+require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log('SESSION_SECRET='+require('crypto').randomBytes(32).toString('hex'))"
# cole no .env
npm run build && npm start      # http://localhost:3000
```

Na primeira visita você cria o acesso em `/setup`. Sem `DATABASE_URL`, o banco é um PostgreSQL embarcado (PGlite) em `./data/pglite` — nada para instalar.

> **Importante:** rodando no seu computador, a rotina das 08h00 só acontece se ele estiver ligado com o servidor aberto. Para funcionar sozinho, publique em um servidor (abaixo).

## Publicar (rotina 24/7)

**Opção A — Railway / Render / Fly.io / VPS com Docker (recomendado para começar):**
1. Suba este repositório; o `Dockerfile` já está pronto.
2. Monte um volume persistente em `/app/data` (ou defina `DATABASE_URL` de um Postgres/Supabase).
3. Variáveis: `ENCRYPTION_KEY`, `SESSION_SECRET`, `APP_URL` (URL pública https), `SCHEDULER_ENABLED=true` e as das integrações.
4. Com `APP_URL` https, o ClickUp passa a usar webhook (tarefas novas em segundos).

**Opção B — Vercel + Supabase:** defina `DATABASE_URL`, `SCHEDULER_ENABLED=false` e um cron externo a cada minuto (n8n, cron-job.org) chamando `GET /api/cron/tick` com `Authorization: Bearer $CRON_SECRET`.

Use **uma única instância** com PGlite. Com Postgres, a idempotência por `run_key` impede execuções duplicadas.

## Credenciais (peça só quando for conectar)

- **Meta:** Business Manager → Usuários do sistema → gerar token com `ads_read` (e `ads_management` para executar ações aprovadas). Atribua as contas de anúncio ao usuário do sistema.
- **Google:** Google Cloud → Credenciais → ID do cliente OAuth (Aplicativo da Web), redirect `APP_URL/api/oauth/google/callback`; ative Google Ads API e Drive API. Developer token em Google Ads → Ferramentas → Central de API (contas de teste funcionam com token “test”; produção exige aprovação do Google). Se as contas estão sob uma MCC, defina `GOOGLE_ADS_LOGIN_CUSTOMER_ID`.
- **ClickUp:** Settings → Apps → API Token (`pk_…`).
- **Claude API:** console.anthropic.com → API Keys (ou `ANTHROPIC_API_KEY` no servidor).

Tokens são criptografados com AES-256-GCM (`ENCRYPTION_KEY`) antes de gravar. Senhas de usuário com bcrypt. Nenhum segredo é devolvido para a interface.

## Comandos

```bash
npm test            # 39 testes: prazos, matching, auditoria, resumo, fluxo ClickUp com banco real e APIs simuladas
npm run typecheck
npm run seed:demo   # dados de DEMONSTRAÇÃO (marcados e removíveis)
npm run routine:run # força a rotina diária agora (todos os usuários)
```

## Regras implementadas que valem conferir

- **Prazos:** simples = mesmo dia útil; moderada = +2 dias úteis; complexa = +3 (configurável, máx. 3). Criada às 12h00 ou depois → data-base é o próximo dia útil. Fins de semana e feriados cadastrados são pulados. Problemas urgentes usam a regra simples.
- **Duplicidade:** antes de criar, o sistema verifica a tarefa vinculada ao diagnóstico e tarefas abertas com o mesmo título; se existir, comenta com os dados novos em vez de criar outra.
- **Amostra mínima:** padrão 10 conversões; abaixo disso não há recomendação de pausar/escalar.
- **Notificações:** a mesma ocorrência não é reenviada, exceto se piorar de severidade ou se for urgente e continuar aberta após 24h.
- **Escala:** só é sugerida quando o custo ficou abaixo da meta nas duas últimas semanas, com amostra; a execução (+20% no orçamento diário) exige aprovação e é editável.

Veja `docs/ARCHITECTURE.md` para arquitetura, fluxo de dados e banco.
