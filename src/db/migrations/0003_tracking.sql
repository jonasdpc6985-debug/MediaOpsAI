-- Fase 6: páginas monitoradas (sites e landing pages) e histórico de verificações de rastreamento.
CREATE TABLE IF NOT EXISTS tracked_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  url text NOT NULL,
  label text,
  kind text NOT NULL DEFAULT 'lp',
  expected jsonb NOT NULL DEFAULT '{}',
  active boolean NOT NULL DEFAULT true,
  last_checked_at timestamptz,
  last_score integer,
  last_severity text,
  last_issue_count integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, url)
);
CREATE INDEX IF NOT EXISTS tracked_pages_user_idx ON tracked_pages (user_id);

CREATE TABLE IF NOT EXISTS tracking_checks (
  id bigserial PRIMARY KEY,
  page_id uuid NOT NULL REFERENCES tracked_pages(id) ON DELETE CASCADE,
  checked_at timestamptz NOT NULL DEFAULT now(),
  http_status integer,
  final_url text,
  load_ms integer,
  error text,
  detected jsonb,
  containers jsonb NOT NULL DEFAULT '[]',
  pixels jsonb NOT NULL DEFAULT '[]',
  issues jsonb NOT NULL DEFAULT '[]',
  checklist jsonb NOT NULL DEFAULT '[]',
  score integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS tracking_checks_page_idx ON tracking_checks (page_id, checked_at DESC);
