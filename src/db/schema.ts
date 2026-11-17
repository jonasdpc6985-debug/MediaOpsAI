import {
  pgTable, uuid, text, timestamp, jsonb, integer, boolean, numeric, bigint, bigserial, date,
} from "drizzle-orm/pg-core";

const num = (n: string) => numeric(n, { mode: "number" });
const big = (n: string) => bigint(n, { mode: "number" });
const ts = (n: string) => timestamp(n, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Thresholds = {
  cpaTolerancePct?: number;
  minConversions?: number;
  frequencyMax?: number;
  ctrDropPct?: number;
  spendSpikeMultiplier?: number;
  budgetAlertPct?: number;
};

export const settings = pgTable("settings", {
  userId: uuid("user_id").primaryKey(),
  timezone: text("timezone").notNull(),
  routineTime: text("routine_time").notNull(),
  routineDays: jsonb("routine_days").$type<number[]>().notNull(),
  workdayEnd: text("workday_end").notNull(),
  holidays: jsonb("holidays").$type<string[]>().notNull(),
  dueDays: jsonb("due_days").$type<{ simple: number; moderate: number; complex: number }>().notNull(),
  thresholds: jsonb("thresholds").$type<Thresholds>().notNull(),
  intradayIntervalMin: integer("intraday_interval_min").notNull(),
  clickupPollMin: integer("clickup_poll_min").notNull(),
  notifyWebhookUrl: text("notify_webhook_url"),
  clickupDefaultListId: text("clickup_default_list_id"),
  autoCreateTasks: boolean("auto_create_tasks").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const integrations = pgTable("integrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  provider: text("provider").notNull(),
  status: text("status").notNull().default("disconnected"),
  credentialsEnc: text("credentials_enc"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  lastTestedAt: ts("last_tested_at"),
  lastError: text("last_error"),
  expiresAt: ts("expires_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  name: text("name").notNull(),
  aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
  niche: text("niche"),
  products: text("products"),
  region: text("region"),
  website: text("website"),
  landingPages: jsonb("landing_pages").$type<string[]>().notNull().default([]),
  instagram: text("instagram"),
  facebook: text("facebook"),
  driveFolderUrl: text("drive_folder_url"),
  playbookUrl: text("playbook_url"),
  clickupListId: text("clickup_list_id"),
  owner: text("owner"),
  notes: text("notes"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const adAccounts = pgTable("ad_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id").notNull(),
  platform: text("platform").$type<"meta" | "google">().notNull(),
  externalId: text("external_id").notNull(),
  name: text("name").notNull(),
  objective: text("objective").$type<"leads" | "sales" | "traffic" | "awareness">().notNull().default("leads"),
  monthlyBudget: num("monthly_budget"),
  goalType: text("goal_type").$type<"CPA" | "CPL" | "ROAS" | null>(),
  goalValue: num("goal_value"),
  region: text("region"),
  product: text("product"),
  owner: text("owner"),
  currency: text("currency"),
  accountStatus: text("account_status"),
  lastSyncAt: ts("last_sync_at"),
  lastSyncError: text("last_sync_error"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const metricsDaily = pgTable("metrics_daily", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  adAccountId: uuid("ad_account_id").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  campaignId: text("campaign_id").notNull(),
  campaignName: text("campaign_name").notNull(),
  campaignStatus: text("campaign_status"),
  spend: num("spend").notNull().default(0),
  impressions: big("impressions").notNull().default(0),
  reach: big("reach"),
  linkClicks: big("link_clicks").notNull().default(0),
  landingPageViews: big("landing_page_views"),
  leads: num("leads").notNull().default(0),
  qualifiedLeads: num("qualified_leads"),
  checkouts: num("checkouts"),
  purchases: num("purchases").notNull().default(0),
  revenue: num("revenue").notNull().default(0),
  isDemo: boolean("is_demo").notNull().default(false),
  collectedAt: ts("collected_at").notNull().defaultNow(),
});

export type AdRef = { id: string; name: string; campaignId?: string; reason?: string };
export type CampaignRef = { id: string; name: string; status: string; dailyBudget?: number | null };

export const accountSnapshots = pgTable("account_snapshots", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  adAccountId: uuid("ad_account_id").notNull(),
  capturedAt: ts("captured_at").notNull().defaultNow(),
  accountStatus: text("account_status"),
  paymentIssue: text("payment_issue"),
  disapprovedAds: jsonb("disapproved_ads").$type<AdRef[]>().notNull().default([]),
  activeCampaigns: jsonb("active_campaigns").$type<CampaignRef[]>().notNull().default([]),
  spendCap: num("spend_cap"),
  amountSpent: num("amount_spent"),
  isDemo: boolean("is_demo").notNull().default(false),
});

export const routineRuns = pgTable("routine_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  kind: text("kind").notNull(),
  runKey: text("run_key").notNull(),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
  status: text("status").notNull().default("running"),
  summary: jsonb("summary").$type<import("@/lib/domain/summary").DailySummary | null>(),
  error: text("error"),
});

export const findings = pgTable("findings", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  adAccountId: uuid("ad_account_id").notNull(),
  clientId: uuid("client_id").notNull(),
  fingerprint: text("fingerprint").notNull(),
  type: text("type").notNull(),
  severity: text("severity").$type<import("@/lib/domain/audit").Severity>().notNull(),
  title: text("title").notNull(),
  what: text("what").notNull(),
  action: text("action").notNull(),
  evidence: jsonb("evidence").$type<import("@/lib/domain/audit").Evidence>().notNull(),
  confidence: text("confidence").notNull(),
  risk: text("risk").notNull(),
  status: text("status").notNull().default("open"),
  firstSeen: ts("first_seen").notNull().defaultNow(),
  lastSeen: ts("last_seen").notNull().defaultNow(),
  notifiedAt: ts("notified_at"),
  notifiedSeverity: text("notified_severity"),
  clickupTaskId: text("clickup_task_id"),
  isDemo: boolean("is_demo").notNull().default(false),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  kind: text("kind").notNull(),
  severity: text("severity").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  link: text("link"),
  fingerprint: text("fingerprint"),
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const clickupTasks = pgTable("clickup_tasks", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  status: text("status"),
  priority: text("priority"),
  dueDate: ts("due_date"),
  url: text("url"),
  listId: text("list_id"),
  listName: text("list_name"),
  clientId: uuid("client_id"),
  matchScore: num("match_score"),
  matchCandidates: jsonb("match_candidates").$type<{ clientId: string; name: string; score: number }[]>().notNull().default([]),
  needsConfirmation: boolean("needs_confirmation").notNull().default(false),
  clientConfirmed: boolean("client_confirmed").notNull().default(false),
  actionText: text("action_text"),
  actionCategory: text("action_category"),
  context: jsonb("context").$type<import("@/lib/services/task-context").TaskContext | null>(),
  dateUpdated: ts("date_updated"),
  firstSeen: ts("first_seen").notNull().defaultNow(),
  createdBySystem: boolean("created_by_system").notNull().default(false),
  closed: boolean("closed").notNull().default(false),
});

export const approvals = pgTable("approvals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  clientId: uuid("client_id"),
  adAccountId: uuid("ad_account_id"),
  findingId: uuid("finding_id"),
  actionType: text("action_type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  what: text("what").notNull(),
  why: text("why").notNull(),
  impact: text("impact").notNull(),
  risks: text("risks").notNull(),
  status: text("status").notNull().default("pending"),
  decidedAt: ts("decided_at"),
  result: text("result"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const activityLog = pgTable("activity_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  userId: uuid("user_id"),
  actor: text("actor").$type<"system" | "user" | "external">().notNull(),
  action: text("action").notNull(),
  clientId: uuid("client_id"),
  entity: text("entity"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const assistantAnswers = pgTable("assistant_answers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  clientId: uuid("client_id").notNull(),
  question: text("question").notNull(),
  clientReply: text("client_reply").notNull(),
  internalAnalysis: text("internal_analysis").notNull(),
  dataUsed: jsonb("data_used").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const trackedPages = pgTable("tracked_pages", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  clientId: uuid("client_id").notNull(),
  url: text("url").notNull(),
  label: text("label"),
  kind: text("kind").$type<import("@/lib/domain/tracking").PageKind>().notNull().default("lp"),
  expected: jsonb("expected").$type<import("@/lib/domain/tracking").Expected>().notNull().default({}),
  active: boolean("active").notNull().default(true),
  lastCheckedAt: ts("last_checked_at"),
  lastScore: integer("last_score"),
  lastSeverity: text("last_severity"),
  lastIssueCount: integer("last_issue_count"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const trackingChecks = pgTable("tracking_checks", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  pageId: uuid("page_id").notNull(),
  checkedAt: ts("checked_at").notNull().defaultNow(),
  httpStatus: integer("http_status"),
  finalUrl: text("final_url"),
  loadMs: integer("load_ms"),
  error: text("error"),
  detected: jsonb("detected").$type<import("@/lib/domain/tracking").Merged | null>(),
  containers: jsonb("containers").$type<import("@/lib/domain/tracking").GtmContainer[]>().notNull().default([]),
  pixels: jsonb("pixels").$type<import("@/lib/domain/tracking").PixelHealth[]>().notNull().default([]),
  issues: jsonb("issues").$type<import("@/lib/domain/tracking").Issue[]>().notNull().default([]),
  checklist: jsonb("checklist").$type<import("@/lib/domain/tracking").ChecklistItem[]>().notNull().default([]),
  score: integer("score").notNull().default(0),
});

export type TrackedPage = typeof trackedPages.$inferSelect;
export type TrackingCheck = typeof trackingChecks.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type AdAccount = typeof adAccounts.$inferSelect;
export type MetricRow = typeof metricsDaily.$inferSelect;
export type Finding = typeof findings.$inferSelect;
export type Settings = typeof settings.$inferSelect;
