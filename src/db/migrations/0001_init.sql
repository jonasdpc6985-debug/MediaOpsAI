-- MediaOps AI — esquema inicial
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  timezone text NOT NULL DEFAULT 'America/Recife',
  routine_time text NOT NULL DEFAULT '08:00',
  routine_days jsonb NOT NULL DEFAULT '[1,2,3,4,5]',
  workday_end text NOT NULL DEFAULT '18:00',
  holidays jsonb NOT NULL DEFAULT '[]',
  due_days jsonb NOT NULL DEFAULT '{"simple":0,"moderate":2,"complex":3}',
  thresholds jsonb NOT NULL DEFAULT '{}',
  intraday_interval_min integer NOT NULL DEFAULT 60,
  clickup_poll_min integer NOT NULL DEFAULT 15,
  notify_webhook_url text,
  clickup_default_list_id text,
  auto_create_tasks boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  status text NOT NULL DEFAULT 'disconnected',
  credentials_enc text,
  meta jsonb NOT NULL DEFAULT '{}',
  last_tested_at timestamptz,
  last_error text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  aliases jsonb NOT NULL DEFAULT '[]',
  niche text,
  products text,
  region text,
  website text,
  landing_pages jsonb NOT NULL DEFAULT '[]',
  instagram text,
  facebook text,
  drive_folder_url text,
  playbook_url text,
  clickup_list_id text,
  owner text,
  notes text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ad_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  platform text NOT NULL,
  external_id text NOT NULL,
  name text NOT NULL,
  objective text NOT NULL DEFAULT 'leads',
  monthly_budget numeric,
  goal_type text,
  goal_value numeric,
  region text,
  product text,
  owner text,
  currency text DEFAULT 'BRL',
  account_status text,
  last_sync_at timestamptz,
  last_sync_error text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_id)
);

CREATE TABLE IF NOT EXISTS metrics_daily (
  id bigserial PRIMARY KEY,
  ad_account_id uuid NOT NULL REFERENCES ad_accounts(id) ON DELETE CASCADE,
  date date NOT NULL,
  campaign_id text NOT NULL,
  campaign_name text NOT NULL,
  campaign_status text,
  spend numeric NOT NULL DEFAULT 0,
  impressions bigint NOT NULL DEFAULT 0,
  reach bigint,
  link_clicks bigint NOT NULL DEFAULT 0,
  landing_page_views bigint,
  leads numeric NOT NULL DEFAULT 0,
  qualified_leads numeric,
  checkouts numeric,
  purchases numeric NOT NULL DEFAULT 0,
  revenue numeric NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  collected_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ad_account_id, date, campaign_id)
);
CREATE INDEX IF NOT EXISTS metrics_daily_acc_date ON metrics_daily (ad_account_id, date);

CREATE TABLE IF NOT EXISTS account_snapshots (
  id bigserial PRIMARY KEY,
  ad_account_id uuid NOT NULL REFERENCES ad_accounts(id) ON DELETE CASCADE,
  captured_at timestamptz NOT NULL DEFAULT now(),
  account_status text,
  payment_issue text,
  disapproved_ads jsonb NOT NULL DEFAULT '[]',
  active_campaigns jsonb NOT NULL DEFAULT '[]',
  spend_cap numeric,
  amount_spent numeric,
  is_demo boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS account_snapshots_acc ON account_snapshots (ad_account_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS routine_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  run_key text NOT NULL UNIQUE,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'running',
  summary jsonb,
  error text
);

CREATE TABLE IF NOT EXISTS findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ad_account_id uuid NOT NULL REFERENCES ad_accounts(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  type text NOT NULL,
  severity text NOT NULL,
  title text NOT NULL,
  what text NOT NULL,
  action text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '{}',
  confidence text NOT NULL,
  risk text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  notified_severity text,
  clickup_task_id text,
  is_demo boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS findings_open_fp ON findings (fingerprint) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  severity text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  link text,
  fingerprint text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS clickup_tasks (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  status text,
  priority text,
  due_date timestamptz,
  url text,
  list_id text,
  list_name text,
  client_id uuid REFERENCES clients(id) ON DELETE SET NULL,
  match_score numeric,
  match_candidates jsonb NOT NULL DEFAULT '[]',
  needs_confirmation boolean NOT NULL DEFAULT false,
  client_confirmed boolean NOT NULL DEFAULT false,
  action_text text,
  action_category text,
  context jsonb,
  date_updated timestamptz,
  first_seen timestamptz NOT NULL DEFAULT now(),
  created_by_system boolean NOT NULL DEFAULT false,
  closed boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id uuid REFERENCES clients(id) ON DELETE CASCADE,
  ad_account_id uuid REFERENCES ad_accounts(id) ON DELETE CASCADE,
  finding_id uuid REFERENCES findings(id) ON DELETE SET NULL,
  action_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  what text NOT NULL,
  why text NOT NULL,
  impact text NOT NULL,
  risks text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  decided_at timestamptz,
  result text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activity_log (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  actor text NOT NULL,
  action text NOT NULL,
  client_id uuid REFERENCES clients(id) ON DELETE SET NULL,
  entity text,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_log_created ON activity_log (created_at DESC);

CREATE TABLE IF NOT EXISTS assistant_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  question text NOT NULL,
  client_reply text NOT NULL,
  internal_analysis text NOT NULL,
  data_used jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
