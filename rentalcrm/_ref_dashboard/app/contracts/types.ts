// Shared types between frontend and backend for the RYW Performance Dashboard.

export type CrmRole = "SUPERADMIN" | "ADMIN" | "TEAM_LEADER" | "SALE EXECUTIVE" | string;

export interface SessionUser {
  loginId: string;
  name: string;
  pseudoName: string;
  roleType: CrmRole;
  adminId: string;
  teamleaderId: string;
  superadminId: string;
  canViewTeam: boolean;
}

export interface LoginResult {
  sessionToken: string;
  user: SessionUser;
}

export interface AgentInfo {
  loginId: string;
  name: string;
  pseudoName: string;
  roleType: CrmRole;
  isWebBucket: boolean;
}

export type PeriodPreset =
  | "today"
  | "yesterday"
  | "week"
  | "biweekly"
  | "month"
  | "custom";

export interface PeriodInput {
  preset: PeriodPreset;
  from?: string; // YYYY-MM-DD (Kolkata) for custom
  to?: string;
  agentPseudo?: string; // management drill-down; ignored for agents
}

export interface TargetSet {
  daily: number;
  weekly: number;
  biweekly: number;
  monthly: number;
}

export interface TargetProgress {
  label: "Daily" | "Weekly" | "Biweekly" | "Monthly";
  periodLabel: string;
  target: number;
  actual: number;
  achievementPct: number;
  gap: number; // actual - target (negative = shortfall)
  pacePct: number | null; // elapsed working days % for the period (null for closed periods)
  projected: number | null; // run-rate projection for the current period
  requiredDaily: number | null; // required avg/day for remaining working days
}

export interface FunnelStage {
  stage: string;
  count: number;
  value: number;
}

export interface SourceSplit {
  source: string; // Call / WhatsApp / WEBSITE / Email
  leads: number;
  won: number;
  convPct: number;
  revenue: number;
}

export interface TrendPoint {
  date: string; // YYYY-MM-DD
  leads: number;
  won: number;
  sales: number;
}

export interface AgentMetrics {
  pseudoName: string;
  displayName: string;
  isWebBucket: boolean;
  // intake
  leadsReceived: number;
  leadsBySource: SourceSplit[];
  // conversion
  wonCount: number; // converted in period (by conversion date)
  salesAmount: number; // min(actualAmount, bookingAmount) summed over bookings whose status changed to WON within the period (changeStatusDate day — the incentive basis)
  salesBookingAmount: number; // sum bookingAmount(WithGst) for conversions in period
  cohortConvPct: number; // leads created in period that are WON (ever)
  avgBookingValue: number;
  revenuePerLead: number;
  // same-day requirement
  sameDayLeads: number;
  sameDayWon: number;
  sameDayConvPct: number;
  // follow-up
  followupPool: number; // open follow-up pool as counted in the CRM tabs (stage tabs can overlap: Follow-up 3 ⊆ Pending Closure)
  followupUniqueLeads: number; // unique leads sitting in any follow-up tab
  followupPoolByStage: { stage: string; count: number }[];
  followupWon: number; // conversions in period that were in the follow-up pool
  directWon: number; // conversions booked directly (never in the follow-up pool)
  overdueFollowups: number;
  // disposal
  lostCount: number;
  lostRatePct: number;
  autoClosedCount: number; // lost leads whose pickup day was after their created day — swept when the pickup date crossed (attributed to pickup day)
  manualClosedCount: number; // lost leads disposed by an agent on/before the service day (attributed to close day)
  // pipeline snapshot
  pipeline: { status: string; count: number }[];
  pendingPaymentCount: number;
  pendingPaymentValue: number;
  importantCount: number;
  untouchedLeads: number; // open > 24h with no status movement
  missingPickupDate: number; // open > 24h with no requirement/pickup date entered
  // targets
  targets: TargetProgress[];
  // trend (daily series for the period)
  trend: TrendPoint[];
}

/** One row in the Attention Required panel. */
export interface TeamAlert {
  severity: "critical" | "warning" | "info";
  text: string;
  /** Classification — drives fold priority and per-agent personalization. */
  kind?: "no-conv" | "hot-soon" | "hot-today" | "pending-closure" | "untouched" | "overdue-fu" | "missing-req" | "team";
  /** Owning agent (CRM pseudoName); absent = team-level alert. */
  pseudoName?: string;
  /** Personal nudge shown only in that agent's own view (hidden from management). */
  agentOnly?: boolean;
}

export interface TeamMetrics {
  from: string;
  to: string;
  generatedAt: number;
  totals: Omit<AgentMetrics, "pseudoName" | "displayName" | "isWebBucket" | "targets" | "trend"> & {
    targets: TargetProgress[];
  };
  agents: AgentMetrics[];
  funnel: FunnelStage[];
  teamTrend: TrendPoint[];
  sourceSplit: SourceSplit[];
  alerts: TeamAlert[];
}

/**
 * Shared, read-only team board for every signed-in user (agents included):
 * the leaderboard rows plus the attention alerts — and nothing else. Agents
 * can see the board but may only drill into their own profile.
 */
export interface LeaderboardResult {
  from: string;
  to: string;
  fetchedAt: number; // when the underlying CRM data was pulled (epoch ms)
  viewerPseudo: string; // requester's own pseudoName (marks their row)
  agents: AgentMetrics[];
  alerts: TeamAlert[]; // management: full team view; agents: only their own alerts
}

export interface TargetConfigRow {
  agentPseudo: string;
  month: string; // YYYY-MM or "default"
  daily: number;
  weekly: number;
  biweekly: number;
  monthly: number;
}

// ---- deep-dive / lead-level detail ----

export interface LeadRow {
  id: number;
  bookingId: string;
  created: string; // YYYY-MM-DD (IST)
  createdHour: number; // 0-23 IST
  requirement: string | null; // pickup date YYYY-MM-DD
  customer: string;
  mobile: string;
  category: string; // e.g. "Car · Hyundai Exter" or package name
  source: string;
  leadType: string;
  owner: string; // pseudoName
  status: string;
  secondStatus: string | null;
  fuStage: string | null;
  amount: number; // actualAmount
  daysToClose: number | null; // created -> changeStatusDate
  nextFollowup: string | null;
  disposalClass: string | null; // LOST leads only, derived
}

export interface BucketStat {
  bucket: string;
  count: number;
  value: number;
}

export interface HourStat {
  hour: number;
  leads: number;
  won: number;
}

export interface WeekdayStat {
  day: string; // Mon..Sun
  leads: number;
  won: number;
  sales: number;
}

export interface CategoryStat {
  category: string;
  leads: number;
  won: number;
  convPct: number;
  revenue: number;
}

export interface DeepDive {
  from: string;
  to: string;
  scope: string; // "team" or agent pseudo
  leadRows: LeadRow[];
  convSpeed: BucketStat[]; // won leads by days-to-close bucket
  hourly: HourStat[];
  weekday: WeekdayStat[];
  categorySplit: CategoryStat[];
  lostBreakdown: BucketStat[]; // disposal classes
}

export interface AppConfig {
  weekOffDay: number; // 0=Sunday .. 6=Saturday
  defaultTargets: TargetSet;
  teamTargets?: TargetSet | null; // explicit team-level override; null/undefined = sum of agent targets
}
