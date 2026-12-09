import {
  mysqlTable,
  serial,
  varchar,
  int,
  bigint,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/mysql-core";

// Per-agent sales targets. month = "default" applies to all months,
// otherwise "YYYY-MM" overrides for that specific month.
export const agentTargets = mysqlTable(
  "agent_targets",
  {
    id: serial("id").primaryKey(),
    agentPseudo: varchar("agent_pseudo", { length: 128 }).notNull(),
    month: varchar("month", { length: 7 }).notNull().default("default"),
    daily: int("daily").notNull().default(12000),
    weekly: int("weekly").notNull().default(72000),
    biweekly: int("biweekly").notNull().default(144000),
    monthly: int("monthly").notNull().default(288000),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("agent_month_idx").on(t.agentPseudo, t.month)],
);

// Key-value app configuration (week-off day, thresholds, etc.)
export const appConfig = mysqlTable("app_config", {
  id: serial("id").primaryKey(),
  configKey: varchar("config_key", { length: 64 }).notNull().unique(),
  configValue: varchar("config_value", { length: 512 }).notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// The day each lead's status changed TO WON — the incentive-attribution day.
// The CRM does not expose this once a booking moves on (WON → ASSIGNED
// overwrites change_status_date), so we persist it ourselves:
//   source = 'observed' — we saw the lead in the won list while status was WON
//   source = 'override' — manual correction from management audit
// Rows are insert-once; the first determination wins unless overridden.
export const leadWonDates = mysqlTable("lead_won_dates", {
  leadId: int("lead_id").primaryKey(),
  wonDate: varchar("won_date", { length: 10 }).notNull(), // YYYY-MM-DD (Asia/Kolkata)
  source: varchar("source", { length: 16 }).notNull().default("observed"),
  note: varchar("note", { length: 300 }),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Dashboard login sessions. Persisted so a server restart (deploy, crash, or
// the platform respawning a dev server) does not log everyone out — the CRM
// JWT inside stays valid for its own 12h lifetime regardless of our restarts.
export const crmSessions = mysqlTable("crm_sessions", {
  sid: varchar("sid", { length: 64 }).primaryKey(),
  token: text("token").notNull(), // CRM JWT (~500 chars, too long for varchar safety)
  userJson: text("user_json").notNull(), // serialized CrmSession["user"]
  createdAtMs: bigint("created_at_ms", { mode: "number" }).notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});
