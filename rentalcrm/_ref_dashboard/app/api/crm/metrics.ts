// Metrics computation over the CRM lead universe. All calendar logic in Asia/Kolkata.

import { isSalesExecutive } from "./client";
import type { CrmLead, CrmUser } from "./client";
import type {
  AgentInfo,
  AgentMetrics,
  AppConfig,
  BucketStat,
  CategoryStat,
  DeepDive,
  FunnelStage,
  HourStat,
  LeadRow,
  SourceSplit,
  TargetConfigRow,
  TargetProgress,
  TargetSet,
  TeamMetrics,
  TrendPoint,
  WeekdayStat,
} from "../../contracts/types";

const TZ = "Asia/Kolkata";
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

export const kdate = (ms?: number | null): string | null => (ms ? dayFmt.format(new Date(ms)) : null);

export function todayKolkata(): string {
  return dayFmt.format(new Date());
}

function parseDay(d: string): Date {
  // interpret YYYY-MM-DD as a Kolkata calendar day
  return new Date(d + "T00:00:00+05:30");
}
function addDays(d: string, n: number): string {
  const t = parseDay(d);
  t.setUTCDate(t.getUTCDate() + n);
  return dayFmt.format(t);
}
function dow(d: string): number {
  return parseDay(d).getUTCDay();
}
function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function cmpDay(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface Period {
  from: string;
  to: string;
  label: string;
}

export function resolvePeriod(preset: string, from?: string, to?: string): Period {
  const today = todayKolkata();
  switch (preset) {
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: y, to: y, label: y };
    }
    case "week": {
      const back = (dow(today) + 6) % 7; // Monday start
      const from = addDays(today, -back);
      return { from, to: addDays(from, 6), label: `${from} → ${addDays(from, 6)}` };
    }
    case "biweekly": {
      const day = Number(today.slice(8, 10));
      const month = today.slice(0, 7);
      const half = day <= 15 ? { from: `${month}-01`, to: `${month}-15` } : { from: `${month}-16`, to: `${month}-${String(daysInMonth(month)).padStart(2, "0")}` };
      return { ...half, label: `${half.from} → ${half.to}` };
    }
    case "month": {
      const month = today.slice(0, 7);
      return { from: `${month}-01`, to: `${month}-${String(daysInMonth(month)).padStart(2, "0")}`, label: month };
    }
    case "custom":
      if (from && to) return { from, to, label: `${from} → ${to}` };
      return { from: today, to: today, label: today };
    case "today":
    default:
      return { from: today, to: today, label: today };
  }
}

const inPeriod = (d: string | null, p: Period) => d != null && cmpDay(d, p.from) >= 0 && cmpDay(d, p.to) <= 0;

// Incentive value of a booking = the amount actually collected: the SMALLER of
// actualAmount and bookingAmount (verified with management against CRM records).
// If one side is missing/zero (not filled), fall back to the other, then total.
const saleValue = (l: CrmLead): number => {
  const actual = Number(l.actualAmount ?? 0);
  const booking = Number(l.bookingAmount ?? 0) || Number(l.bookingAmountWithGst ?? 0);
  if (actual > 0 && booking > 0) return Math.min(actual, booking);
  return actual || booking || Number(l.totalAmount ?? 0);
};

// A lead is a conversion when it appears in the CRM's own won list (payment
// registered; statuses WON/ASSIGNED etc. — early-stage ENQUIRY/INFO rows with
// amounts are NOT bookings). Flagged at fetch time from getWonLeadList.
const hasBooking = (l: CrmLead): boolean => l.inWonList === true;

// SALES ATTRIBUTION RULE (incentive basis): a conversion belongs to the day the
// lead's status CHANGED TO WON — never the creation day, and never the day of a
// LATER status move (WON → ASSIGNED etc.). The CRM overwrites that day when a
// booking progresses, so the true →WON day is pinned at fetch time (override →
// observation log → proxy) as l.wonDate; changeStatusDate is only a fallback.
// wonInPeriod/salesAmount/trend/weekday/target progress all follow this; only
// cohort metrics ("of leads received in period, how many ever converted") use
// createdAt, and lost attribution keeps changeStatusDate (the close day).
const wonDay = (l: CrmLead): string | null => l.wonDate ?? kdate(l.changeStatusDate);

const bookingValue = (l: CrmLead): number =>
  Number(l.bookingAmountWithGst ?? 0) || Number(l.bookingAmount ?? 0);

const ownerOf = (l: CrmLead): string => (l.pseudoName || l.createdByName || "Unassigned").trim();

const WEB_BUCKETS = new Set(["Romeyourway Web", "Nauti Amigo Web", "Rome Your Way", "Nauti Amigo"]);

// ---------- working-day math ----------
function workingDaysBetween(from: string, to: string, weekOffDay: number): { total: number; elapsed: number; remaining: number } {
  const today = todayKolkata();
  let total = 0, elapsed = 0;
  for (let d = from; cmpDay(d, to) <= 0; d = addDays(d, 1)) {
    if (dow(d) === weekOffDay) continue;
    total++;
    if (cmpDay(d, today) <= 0) elapsed++;
  }
  return { total, elapsed, remaining: Math.max(0, total - elapsed) };
}

// ---------- targets ----------
export function resolveTargets(
  pseudo: string,
  month: string,
  rows: TargetConfigRow[],
  defaults: TargetSet,
): TargetSet {
  const specific = rows.find((r) => r.agentPseudo === pseudo && r.month === month);
  const base = rows.find((r) => r.agentPseudo === pseudo && r.month === "default");
  const src = specific ?? base;
  return src
    ? { daily: src.daily, weekly: src.weekly, biweekly: src.biweekly, monthly: src.monthly }
    : defaults;
}

function targetProgress(
  label: TargetProgress["label"],
  period: Period,
  target: number,
  salesOn: (p: Period) => number,
  weekOffDay: number,
): TargetProgress {
  const actual = salesOn(period);
  const today = todayKolkata();
  const isCurrent = cmpDay(today, period.from) >= 0 && cmpDay(today, period.to) <= 0;
  const wd = workingDaysBetween(period.from, period.to, weekOffDay);
  const achievementPct = target > 0 ? (actual / target) * 100 : 0;
  return {
    label,
    periodLabel: period.label,
    target,
    actual,
    achievementPct: Math.round(achievementPct * 10) / 10,
    gap: actual - target,
    pacePct: isCurrent && wd.total > 0 ? Math.round((wd.elapsed / wd.total) * 1000) / 10 : null,
    projected: isCurrent && wd.elapsed > 0 ? Math.round((actual / wd.elapsed) * wd.total) : null,
    requiredDaily: isCurrent && wd.remaining > 0 ? Math.max(0, Math.round((target - actual) / wd.remaining)) : isCurrent ? 0 : null,
  };
}

// ---------- per-agent aggregation ----------
function emptyTrend(p: Period): TrendPoint[] {
  const pts: TrendPoint[] = [];
  for (let d = p.from; cmpDay(d, p.to) <= 0 && pts.length < 62; d = addDays(d, 1)) {
    pts.push({ date: d, leads: 0, won: 0, sales: 0 });
  }
  return pts;
}

const OPEN_STATUSES = new Set(["INFO", "ENQUIRY", "HOT", "ASSIGNED", "FOLLOWUP", "PENDING_CLOSURE"]);
const FU_STAGES = ["Follow-up 1", "Follow-up 2", "Follow-up 3", "Pending Closure"] as const;

export function computeAgentMetrics(
  pseudo: string,
  displayName: string,
  leads: CrmLead[], // this agent's full universe (all time)
  period: Period,
  targets: TargetSet,
  cfg: AppConfig,
): AgentMetrics {
  const mine = leads;
  const createdIn = mine.filter((l) => inPeriod(kdate(l.createdAt), period));
  // conversion day = the day the lead was created and booked (matches the CRM won tab)
  const wonInPeriod = mine.filter((l) => hasBooking(l) && inPeriod(wonDay(l), period));
  const lostInPeriod = mine.filter((l) => l.status === "LOST" && inPeriod(kdate(l.changeStatusDate), period));

  const salesAmount = wonInPeriod.reduce((s, l) => s + saleValue(l), 0);
  const salesBookingAmount = wonInPeriod.reduce((s, l) => s + bookingValue(l), 0);

  // same-day requirement: guest's pickup date == lead creation date
  const sameDay = createdIn.filter((l) => kdate(l.pickupDateTime) === kdate(l.createdAt));
  const sameDayWon = sameDay.filter(hasBooking);

  // follow-up (stage membership comes from the CRM follow-up endpoints).
  // NOTE: the CRM's "Pending Closure" tab includes every Follow-up 3 lead, so a
  // lead can sit in two tabs. Stage counts and the pool total mirror the CRM
  // tabs exactly (tab sum); fuPool stays the unique-lead set for overdue/won splits.
  const openNow = mine.filter((l) => OPEN_STATUSES.has(l.status ?? "") || l.secondStatus === "PENDING_PAYMENT" || l.fuStage);
  const fuPool = mine.filter((l) => l.fuStage != null);
  const fuStageCounts = FU_STAGES.map((label) => ({
    stage: label,
    count: mine.filter((l) => l.fuStages?.includes(label)).length,
  }));
  // Won split. The CRM keeps no follow-up history on won leads (they leave
  // the follow-up buckets and carry no trail), so the honest proxy is timing:
  // won on the creation day = direct (day-0); won on a later day = nurtured
  // ("after follow-up").
  const directWon = wonInPeriod.filter((l) => wonDay(l) != null && wonDay(l) === kdate(l.createdAt));
  const followupWon = wonInPeriod.filter((l) => {
    const w = wonDay(l), c = kdate(l.createdAt);
    return w != null && c != null && cmpDay(w, c) > 0;
  });
  // Overdue follow-ups: the CRM never populates nextFollowupDate, so date-based
  // aging is impossible. Its own aging ladder ends at the "Pending Closure"
  // follow-up stage — that tab IS the overdue set (management's definition).
  const overdueFU = fuPool.filter((l) => l.fuStages?.includes("Pending Closure"));

  // Disposal split. The CRM freezes changeStatusDate at creation when a lead
  // is auto-swept after its pickup date crosses, so close timestamps can't
  // separate auto from manual. Working rule: pickup day AFTER created day =
  // the lead lived until its service date and was swept at crossing (auto —
  // attributed to the pickup day); pickup day on/before created day = an
  // agent disposed it while the service date was still ahead (manual —
  // attributed to the close day).
  const autoClosed = mine.filter((l) => {
    if (l.status !== "LOST") return false;
    const pd = kdate(l.pickupDateTime), cd = kdate(l.createdAt);
    return pd != null && cd != null && cmpDay(pd, cd) > 0 && inPeriod(pd, period);
  });
  const manualClosed = lostInPeriod.filter((l) => {
    const pd = kdate(l.pickupDateTime), cd = kdate(l.createdAt);
    return pd == null || cd == null || cmpDay(pd, cd) <= 0;
  });

  const untouched = openNow.filter((l) => {
    const c = l.createdAt ?? 0;
    const moved = l.changeStatusDate && l.changeStatusDate > c + 60_000;
    return Date.now() - c > 24 * 3600_000 && !moved;
  });

  // accountability: open leads older than 24h with no requirement/pickup date entered
  const missingPickupDate = openNow.filter(
    (l) => !l.pickupDateTime && Date.now() - (l.createdAt ?? 0) > 24 * 3600_000,
  );

  // pipeline snapshot
  const statusCounts = new Map<string, number>();
  for (const l of mine) {
    const st = l.status ?? "UNKNOWN";
    if (st === "WON" || st === "LOST") continue;
    statusCounts.set(st, (statusCounts.get(st) ?? 0) + 1);
  }
  const pendingPayment = mine.filter((l) => l.secondStatus === "PENDING_PAYMENT" && l.status !== "WON" && l.status !== "LOST");

  // source split (cohort: created in period)
  const srcMap = new Map<string, { leads: number; won: number; revenue: number }>();
  for (const l of createdIn) {
    const src = l.leadOrigine || "Unknown";
    const e = srcMap.get(src) ?? { leads: 0, won: 0, revenue: 0 };
    e.leads++;
    if (hasBooking(l)) {
      e.won++;
      e.revenue += saleValue(l);
    }
    srcMap.set(src, e);
  }
  const leadsBySource: SourceSplit[] = [...srcMap.entries()]
    .map(([source, v]) => ({
      source,
      leads: v.leads,
      won: v.won,
      convPct: v.leads ? Math.round((v.won / v.leads) * 1000) / 10 : 0,
      revenue: v.revenue,
    }))
    .sort((a, b) => b.leads - a.leads);

  // trend
  const trend = emptyTrend(period);
  const byDay = new Map(trend.map((t) => [t.date, t]));
  for (const l of createdIn) {
    const t = byDay.get(kdate(l.createdAt)!);
    if (t) t.leads++;
  }
  for (const l of wonInPeriod) {
    const t = byDay.get(wonDay(l)!);
    if (t) {
      t.won++;
      t.sales += saleValue(l);
    }
  }

  // targets: Daily / Weekly / Biweekly / Monthly cards (current periods)
  const salesOn = (p: Period) =>
    mine
      .filter((l) => hasBooking(l) && inPeriod(wonDay(l), p))
      .reduce((s, l) => s + saleValue(l), 0);
  const targetCards: TargetProgress[] = [
    targetProgress("Daily", resolvePeriod("today"), targets.daily, salesOn, cfg.weekOffDay),
    targetProgress("Weekly", resolvePeriod("week"), targets.weekly, salesOn, cfg.weekOffDay),
    targetProgress("Biweekly", resolvePeriod("biweekly"), targets.biweekly, salesOn, cfg.weekOffDay),
    targetProgress("Monthly", resolvePeriod("month"), targets.monthly, salesOn, cfg.weekOffDay),
  ];

  const cohortWon = createdIn.filter(hasBooking).length;

  return {
    pseudoName: pseudo,
    displayName,
    isWebBucket: WEB_BUCKETS.has(pseudo),
    leadsReceived: createdIn.length,
    leadsBySource,
    wonCount: wonInPeriod.length,
    salesAmount,
    salesBookingAmount,
    cohortConvPct: createdIn.length ? Math.round((cohortWon / createdIn.length) * 1000) / 10 : 0,
    avgBookingValue: wonInPeriod.length ? Math.round(salesAmount / wonInPeriod.length) : 0,
    revenuePerLead: createdIn.length ? Math.round(salesAmount / createdIn.length) : 0,
    sameDayLeads: sameDay.length,
    sameDayWon: sameDayWon.length,
    sameDayConvPct: sameDay.length ? Math.round((sameDayWon.length / sameDay.length) * 1000) / 10 : 0,
    followupPool: fuStageCounts.reduce((s, x) => s + x.count, 0),
    followupUniqueLeads: fuPool.length,
    followupPoolByStage: fuStageCounts,
    followupWon: followupWon.length,
    directWon: directWon.length,
    overdueFollowups: overdueFU.length,
    lostCount: lostInPeriod.length,
    lostRatePct: createdIn.length ? Math.round((createdIn.filter((l) => l.status === "LOST").length / createdIn.length) * 1000) / 10 : 0,
    autoClosedCount: autoClosed.length,
    manualClosedCount: manualClosed.length,
    pipeline: [...statusCounts.entries()].map(([status, count]) => ({ status, count })),
    pendingPaymentCount: pendingPayment.length,
    pendingPaymentValue: pendingPayment.reduce((s, l) => s + saleValue(l), 0),
    importantCount: mine.filter((l) => l.secondStatus === "IMPORTANT" && l.status !== "WON" && l.status !== "LOST").length,
    untouchedLeads: untouched.length,
    missingPickupDate: missingPickupDate.length,
    targets: targetCards,
    trend,
  };
}

// ---------- team rollup ----------
export function computeTeamMetrics(
  universe: CrmLead[],
  users: CrmUser[],
  period: Period,
  targetRows: TargetConfigRow[],
  cfg: AppConfig,
): TeamMetrics {
  const month = period.to.slice(0, 7);

  // Agent registry: SALE EXECUTIVE profiles only (web pseudo-accounts excluded).
  // The whole team dashboard measures the sales floor — superadmin/admin/team-leader
  // activity is out of scope.
  const registry = new Map<string, AgentInfo>();
  for (const u of users) {
    if (!isSalesExecutive(u.roleType)) continue;
    const pseudo = (u.pseudoName || `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.loginId).trim();
    if (WEB_BUCKETS.has(pseudo)) continue;
    registry.set(pseudo, {
      loginId: u.loginId,
      name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim(),
      pseudoName: pseudo,
      roleType: u.roleType,
      isWebBucket: false,
    });
  }
  const salesUniverse = universe.filter((l) => registry.has(ownerOf(l)));

  const agents: AgentMetrics[] = [...registry.values()]
    .map((a) =>
      computeAgentMetrics(
        a.pseudoName,
        a.name || a.pseudoName,
        salesUniverse.filter((l) => ownerOf(l) === a.pseudoName),
        period,
        resolveTargets(a.pseudoName, month, targetRows, cfg.defaultTargets),
        cfg,
      ),
    )
    .sort((a, b) => b.salesAmount - a.salesAmount);

  // totals (sales executives only)
  const createdIn = salesUniverse.filter((l) => inPeriod(kdate(l.createdAt), period));
  const wonInPeriod = salesUniverse.filter((l) => hasBooking(l) && inPeriod(wonDay(l), period));
  const lostInPeriod = salesUniverse.filter((l) => l.status === "LOST" && inPeriod(kdate(l.changeStatusDate), period));
  const salesAmount = wonInPeriod.reduce((s, l) => s + saleValue(l), 0);
  const salesBookingAmount = wonInPeriod.reduce((s, l) => s + bookingValue(l), 0);
  const sameDay = createdIn.filter((l) => kdate(l.pickupDateTime) === kdate(l.createdAt));
  // Follow-up pool mirrors the CRM follow-up tabs exactly (all owners, not just
  // sales execs) so management sees the same 29/21/21/111 split as the CRM.
  // Sales metrics above stay sales-exec-scoped; only the pool is CRM-wide.
  const fuPool = universe.filter((l) => l.fuStage != null);
  const today = todayKolkata();

  const srcMap = new Map<string, { leads: number; won: number; revenue: number }>();
  for (const l of createdIn) {
    const src = l.leadOrigine || "Unknown";
    const e = srcMap.get(src) ?? { leads: 0, won: 0, revenue: 0 };
    e.leads++;
    if (hasBooking(l)) {
      e.won++;
      e.revenue += saleValue(l);
    }
    srcMap.set(src, e);
  }
  const sourceSplit: SourceSplit[] = [...srcMap.entries()]
    .map(([source, v]) => ({ source, leads: v.leads, won: v.won, convPct: v.leads ? Math.round((v.won / v.leads) * 1000) / 10 : 0, revenue: v.revenue }))
    .sort((a, b) => b.leads - a.leads);

  // funnel = current status distribution of the period's cohort.
  // "Hot" uses the CRM's own Hot Lead tab rule (created day == pickup day),
  // not the unused HOT status flag. Values are booking amounts.
  const funnelDefs: [string, (l: CrmLead) => boolean][] = [
    ["Received", () => true],
    ["Enquiry", (l) => l.status === "ENQUIRY"],
    ["Hot", (l) => { const c = kdate(l.createdAt), p = kdate(l.pickupDateTime); return c != null && c === p; }],
    ["In Follow-up", (l) => l.fuStage != null],
    ["Pending Payment", (l) => l.secondStatus === "PENDING_PAYMENT" && l.status !== "WON" && l.status !== "LOST"],
    ["Won", (l) => hasBooking(l)],
    ["Lost", (l) => l.status === "LOST"],
  ];
  const funnel: FunnelStage[] = funnelDefs.map(([stage, f]) => {
    const ls = createdIn.filter(f);
    return { stage, count: ls.length, value: ls.reduce((s, l) => s + bookingValue(l), 0) };
  });

  // team trend
  const teamTrend = emptyTrend(period);
  const byDay = new Map(teamTrend.map((t) => [t.date, t]));
  for (const l of createdIn) byDay.get(kdate(l.createdAt)!)?.leads !== undefined && byDay.get(kdate(l.createdAt)!)!.leads++;
  for (const l of wonInPeriod) {
    const t = byDay.get(wonDay(l)!);
    if (t) {
      t.won++;
      t.sales += saleValue(l);
    }
  }

  // team target: explicit override (set in Settings, reflects on-duty strength
  // after week-offs) or fallback = sum of per-agent targets
  const teamTargetSet: TargetSet = cfg.teamTargets ?? {
    daily: agents.reduce((s, a) => s + (a.targets[0]?.target ?? 0), 0),
    weekly: agents.reduce((s, a) => s + (a.targets[1]?.target ?? 0), 0),
    biweekly: agents.reduce((s, a) => s + (a.targets[2]?.target ?? 0), 0),
    monthly: agents.reduce((s, a) => s + (a.targets[3]?.target ?? 0), 0),
  };
  const salesOn = (p: Period) =>
    salesUniverse
      .filter((l) => hasBooking(l) && inPeriod(wonDay(l), p))
      .reduce((s, l) => s + saleValue(l), 0);
  const teamTargets: TargetProgress[] = [
    targetProgress("Daily", resolvePeriod("today"), teamTargetSet.daily, salesOn, cfg.weekOffDay),
    targetProgress("Weekly", resolvePeriod("week"), teamTargetSet.weekly, salesOn, cfg.weekOffDay),
    targetProgress("Biweekly", resolvePeriod("biweekly"), teamTargetSet.biweekly, salesOn, cfg.weekOffDay),
    targetProgress("Monthly", resolvePeriod("month"), teamTargetSet.monthly, salesOn, cfg.weekOffDay),
  ];

  const pendingPayment = salesUniverse.filter((l) => l.secondStatus === "PENDING_PAYMENT" && l.status !== "WON" && l.status !== "LOST");
  // Disposal split — same rule as the agent view (see there for the why):
  // pickup day after created day = swept at crossing (auto, by pickup day);
  // otherwise disposed by an agent (manual, by close day).
  const autoClosed = salesUniverse.filter((l) => {
    if (l.status !== "LOST") return false;
    const pd = kdate(l.pickupDateTime), cd = kdate(l.createdAt);
    return pd != null && cd != null && cmpDay(pd, cd) > 0 && inPeriod(pd, period);
  });
  const manualClosed = lostInPeriod.filter((l) => {
    const pd = kdate(l.pickupDateTime), cd = kdate(l.createdAt);
    return pd == null || cd == null || cmpDay(pd, cd) <= 0;
  });

  // alerts — tagged with kind + owning agent so the API can serve a
  // personalized view (agents: only their own) and a team view (management).
  const alerts: TeamMetrics["alerts"] = [];

  // Hot leads — the CRM "Hot Lead" tab rule: created day == pickup day
  // (same-day requirement). Today's queue = created today AND pickup today,
  // still open. The CRM's all-lead pool only holds INFO/ENQUIRY leads, so
  // WON/LOST/ASSIGNED are excluded to mirror the tab's count. Notifications
  // carry lead names + pickup times so they're actionable from the carousel.
  const tomorrow = addDays(today, 1);
  const hotTimeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
  const isOpenLead = (l: CrmLead) => l.status !== "WON" && l.status !== "LOST" && l.status !== "ASSIGNED";
  const isHotLead = (l: CrmLead) => {
    const c = kdate(l.createdAt), p = kdate(l.pickupDateTime);
    return isOpenLead(l) && c != null && c === p;
  };
  const byPseudo = (list: CrmLead[]): Map<string, CrmLead[]> => {
    const m = new Map<string, CrmLead[]>();
    for (const l of list) {
      const o = ownerOf(l);
      const arr = m.get(o) ?? [];
      arr.push(l);
      m.set(o, arr);
    }
    return m;
  };
  const byPickup = (list: CrmLead[]) => [...list].sort((x, y) => (x.pickupDateTime ?? 0) - (y.pickupDateTime ?? 0));
  const queueDesc = (leads: CrmLead[]): string =>
    byPickup(leads)
      .slice(0, 3)
      .map((l) => `${(l.customeName ?? "").trim() || "Customer"}${l.pickupDateTime ? ` ${hotTimeFmt.format(new Date(l.pickupDateTime))}` : ""}`)
      .join(", ") + (leads.length > 3 ? ` +${leads.length - 3} more` : "");
  const splitDesc = (m: Map<string, CrmLead[]>): string =>
    [...m.entries()]
      .filter(([, v]) => v.length > 0)
      .sort((x, y) => y[1].length - x[1].length)
      .map(([p, v]) => `${agents.find((a) => a.pseudoName === p)?.displayName ?? p}: ${v.length}`)
      .join(" · ");
  const teamCount = (m: Map<string, CrmLead[]>) => [...m.values()].reduce((s, v) => s + v.length, 0);

  const hotTodayByPseudo = byPseudo(salesUniverse.filter((l) => isHotLead(l) && kdate(l.pickupDateTime) === today));

  // Pickup reminders: hot leads whose service starts within the next hour.
  // Alerts regenerate on every dashboard fetch (60s), so the countdown stays
  // live and new leads enter the window automatically.
  const nowMs = Date.now();
  const soonByPseudo = byPseudo(
    [...hotTodayByPseudo.values()].flat().filter((l) => l.pickupDateTime != null && l.pickupDateTime > nowMs && l.pickupDateTime - nowMs <= 3_600_000),
  );

  // Pending closures — the CRM "Pending Closures" tab rule: captured by
  // pickup date regardless of when the lead was created; hot leads excluded.
  // Today tab = pickup today, Tomorrow tab = pickup tomorrow.
  const pcTodayByPseudo = byPseudo(salesUniverse.filter((l) => isOpenLead(l) && !isHotLead(l) && kdate(l.pickupDateTime) === today));
  const pcTomorrowByPseudo = byPseudo(salesUniverse.filter((l) => isOpenLead(l) && !isHotLead(l) && kdate(l.pickupDateTime) === tomorrow));

  for (const a of agents) {
    if (a.isWebBucket) continue;
    const hotLeads = hotTodayByPseudo.get(a.pseudoName) ?? [];
    const hot = hotLeads.length;
    if (hot > 0) alerts.push({ severity: "critical", kind: "hot-today", pseudoName: a.pseudoName, agentOnly: true, text: `${hot} hot lead${hot > 1 ? "s" : ""} today — ${queueDesc(hotLeads)} — call & close before end of day` });
    const soon = byPickup(soonByPseudo.get(a.pseudoName) ?? []);
    if (soon.length > 0) {
      const desc = soon
        .slice(0, 3)
        .map((l) => `${(l.customeName ?? "").trim() || "Customer"} ${hotTimeFmt.format(new Date(l.pickupDateTime!))} (in ${Math.max(1, Math.round((l.pickupDateTime! - nowMs) / 60000))}m)`)
        .join(", ");
      alerts.push({ severity: "critical", kind: "hot-soon", pseudoName: a.pseudoName, agentOnly: true, text: `Pickup within 1 hour — ${desc}${soon.length > 3 ? ` +${soon.length - 3} more` : ""} — confirm now` });
    }
    const pcToday = pcTodayByPseudo.get(a.pseudoName) ?? [];
    if (pcToday.length > 0) alerts.push({ severity: "warning", kind: "pending-closure", pseudoName: a.pseudoName, agentOnly: true, text: `${pcToday.length} pending closure${pcToday.length > 1 ? "s" : ""} with pickup today — ${queueDesc(pcToday)} — close once service is done` });
    const pcTomorrow = pcTomorrowByPseudo.get(a.pseudoName) ?? [];
    if (pcTomorrow.length > 0) alerts.push({ severity: "info", kind: "pending-closure", pseudoName: a.pseudoName, agentOnly: true, text: `${pcTomorrow.length} pending closure${pcTomorrow.length > 1 ? "s" : ""} scheduled for pickup tomorrow` });
    // (no overdue-follow-up alert: the pending-closure notifications above
    // cover the actionable slice; the full Pending Closure backlog count lives
    // in the Follow-up Health panel)
    if (a.untouchedLeads > 0) alerts.push({ severity: "critical", kind: "untouched", pseudoName: a.pseudoName, text: `${a.displayName}: ${a.untouchedLeads} lead${a.untouchedLeads > 1 ? "s" : ""} untouched > 24h` });
    if (a.missingPickupDate > 0) alerts.push({ severity: "warning", kind: "missing-req", pseudoName: a.pseudoName, text: `${a.displayName}: ${a.missingPickupDate} open lead${a.missingPickupDate > 1 ? "s" : ""} missing requirement date` });
    const daily = a.targets[0];
    if (daily && daily.target > 0 && daily.actual === 0 && a.leadsReceived > 0 && period.from === today) {
      alerts.push({ severity: "info", kind: "no-conv", pseudoName: a.pseudoName, text: `${a.displayName}: ${a.leadsReceived} leads today, no conversion yet` });
    }
  }
  const hotTeam = teamCount(hotTodayByPseudo);
  if (hotTeam > 0) alerts.push({ severity: "critical", kind: "hot-today", text: `${hotTeam} hot lead${hotTeam > 1 ? "s" : ""} today — ${splitDesc(hotTodayByPseudo)}` });
  const soonTeam = teamCount(soonByPseudo);
  if (soonTeam > 0) alerts.push({ severity: "critical", kind: "hot-soon", text: `${soonTeam} hot-lead pickup${soonTeam > 1 ? "s" : ""} within 1 hour — ${splitDesc(soonByPseudo)}` });
  const pcTodayTeam = teamCount(pcTodayByPseudo);
  if (pcTodayTeam > 0) alerts.push({ severity: "warning", kind: "pending-closure", text: `${pcTodayTeam} pending closure${pcTodayTeam > 1 ? "s" : ""} with pickup today — ${splitDesc(pcTodayByPseudo)}` });
  const pcTomorrowTeam = teamCount(pcTomorrowByPseudo);
  if (pcTomorrowTeam > 0) alerts.push({ severity: "info", kind: "pending-closure", text: `${pcTomorrowTeam} pending closure${pcTomorrowTeam > 1 ? "s" : ""} scheduled for pickup tomorrow` });
  const m = teamTargets[3];
  if (m && m.pacePct != null && m.achievementPct + 5 < m.pacePct) {
    alerts.push({ severity: "critical", kind: "team", text: `Team month pace behind: ${m.achievementPct}% achieved vs ${m.pacePct}% of working days elapsed` });
  }
  alerts.sort((a, b) => ({ critical: 0, warning: 1, info: 2 })[a.severity] - ({ critical: 0, warning: 1, info: 2 })[b.severity]);

  return {
    from: period.from,
    to: period.to,
    generatedAt: Date.now(),
    totals: {
      leadsReceived: createdIn.length,
      leadsBySource: sourceSplit,
      wonCount: wonInPeriod.length,
      salesAmount,
      salesBookingAmount,
      cohortConvPct: createdIn.length ? Math.round((createdIn.filter(hasBooking).length / createdIn.length) * 1000) / 10 : 0,
      avgBookingValue: wonInPeriod.length ? Math.round(salesAmount / wonInPeriod.length) : 0,
      revenuePerLead: createdIn.length ? Math.round(salesAmount / createdIn.length) : 0,
      sameDayLeads: sameDay.length,
      sameDayWon: sameDay.filter(hasBooking).length,
      sameDayConvPct: sameDay.length ? Math.round((sameDay.filter(hasBooking).length / sameDay.length) * 1000) / 10 : 0,
      followupPool: FU_STAGES.reduce((s, label) => s + universe.filter((l) => l.fuStages?.includes(label)).length, 0),
      followupUniqueLeads: fuPool.length,
      followupPoolByStage: FU_STAGES.map((label) => ({ stage: label, count: universe.filter((l) => l.fuStages?.includes(label)).length })),
      followupWon: wonInPeriod.filter((l) => { const w = wonDay(l), c = kdate(l.createdAt); return w != null && c != null && cmpDay(w, c) > 0; }).length,
      directWon: wonInPeriod.filter((l) => wonDay(l) != null && wonDay(l) === kdate(l.createdAt)).length,
      overdueFollowups: fuPool.filter((l) => l.fuStages?.includes("Pending Closure")).length,
      lostCount: lostInPeriod.length,
      lostRatePct: createdIn.length ? Math.round((createdIn.filter((l) => l.status === "LOST").length / createdIn.length) * 1000) / 10 : 0,
      autoClosedCount: autoClosed.length,
      manualClosedCount: manualClosed.length,
      pipeline: [],
      pendingPaymentCount: pendingPayment.length,
      pendingPaymentValue: pendingPayment.reduce((s, l) => s + saleValue(l), 0),
      importantCount: salesUniverse.filter((l) => l.secondStatus === "IMPORTANT" && l.status !== "WON" && l.status !== "LOST").length,
      untouchedLeads: agents.reduce((s, a) => s + a.untouchedLeads, 0),
      missingPickupDate: agents.reduce((s, a) => s + a.missingPickupDate, 0),
      targets: teamTargets,
    },
    agents,
    funnel,
    teamTrend,
    sourceSplit,
    alerts,
  };
}

export function computeAgentView(
  universe: CrmLead[],
  pseudo: string,
  displayName: string,
  period: Period,
  targetRows: TargetConfigRow[],
  cfg: AppConfig,
): AgentMetrics {
  const month = period.to.slice(0, 7);
  return computeAgentMetrics(
    pseudo,
    displayName,
    universe.filter((l) => ownerOf(l) === pseudo),
    period,
    resolveTargets(pseudo, month, targetRows, cfg.defaultTargets),
    cfg,
  );
}

// ---------- deep-dive: lead-level detail & performance visuals ----------
const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false });

/** Disposal class for LOST leads — real CRM lost reason when present, else derived from dates. */
function disposalClass(l: CrmLead, today: string): string {
  const real = (l.lostReason ?? "").trim();
  if (real) return l.lostRemark?.trim() ? `${real} — ${l.lostRemark.trim()}` : real;
  const created = kdate(l.createdAt);
  const closed = kdate(l.changeStatusDate) ?? kdate(l.updatedAt);
  const pickup = kdate(l.pickupDateTime);
  if (pickup && closed && cmpDay(pickup, closed) < 0) return "Auto-closed — requirement date crossed";
  if (created && closed && cmpDay(created, closed) === 0) return "Same-day decline";
  if (l.nextFollowupDate && closed && cmpDay(kdate(l.nextFollowupDate)!, today) < 0 && l.fuStage == null)
    return "Died after missed follow-up";
  return "Died during follow-up";
}

export function computeDeepDive(
  universe: CrmLead[],
  users: CrmUser[],
  period: Period,
  scopePseudo: string | null, // null = sales team (SALE EXECUTIVE, non-web)
): DeepDive {
  const today = todayKolkata();

  // scope leads: team = sales executives only; agent = that pseudo
  let salesSet: Set<string> | null = null;
  if (scopePseudo == null) {
    salesSet = new Set(
      users
        .filter((u) => isSalesExecutive(u.roleType))
        .map((u) => (u.pseudoName || "").trim())
        .filter((p) => p && !WEB_BUCKETS.has(p)),
    );
  }
  const scoped = universe.filter((l) =>
    scopePseudo != null ? ownerOf(l) === scopePseudo : salesSet!.has(ownerOf(l)),
  );

  const createdIn = scoped.filter((l) => inPeriod(kdate(l.createdAt), period));
  const wonInPeriod = scoped.filter((l) => hasBooking(l) && inPeriod(wonDay(l), period));
  const lostInPeriod = scoped.filter((l) => l.status === "LOST" && inPeriod(kdate(l.changeStatusDate), period));

  // per-lead rows: everything touched in the period (created, closed, or still open)
  const touched = scoped.filter(
    (l) =>
      inPeriod(kdate(l.createdAt), period) ||
      inPeriod(kdate(l.changeStatusDate), period) ||
      (l.status !== "WON" && l.status !== "LOST"),
  );
  const leadRows: LeadRow[] = touched
    .map((l) => {
      const created = kdate(l.createdAt);
      const closed = l.status === "LOST" ? kdate(l.changeStatusDate) : wonDay(l);
      const cat = [l.categoryTypeName, l.category].filter(Boolean).join(" · ") || (l.superCategory ?? "") || "—";
      return {
        id: l.id,
        bookingId: String(l.bookingId ?? ""),
        created: created ?? "",
        createdHour: l.createdAt ? Number(hourFmt.format(new Date(l.createdAt))) % 24 : 0,
        requirement: kdate(l.pickupDateTime),
        customer: l.customeName || "—",
        mobile: l.customerMobile || "",
        category: cat,
        source: l.leadOrigine || "Unknown",
        leadType: l.leadType || "",
        owner: ownerOf(l),
        status: l.status ?? "UNKNOWN",
        secondStatus: l.secondStatus ?? null,
        fuStage: l.fuStage ?? null,
        amount: saleValue(l),
        daysToClose:
          created && closed && (l.status === "WON" || l.status === "LOST")
            ? Math.round((parseDay(closed).getTime() - parseDay(created).getTime()) / 86_400_000)
            : null,
        nextFollowup: kdate(l.nextFollowupDate),
        disposalClass: l.status === "LOST" ? disposalClass(l, today) : null,
      };
    })
    .sort((a, b) => (a.created < b.created ? 1 : -1));

  // conversion speed buckets (won in period)
  const speedDefs: [string, (d: number) => boolean][] = [
    ["Same day", (d) => d === 0],
    ["1–2 days", (d) => d >= 1 && d <= 2],
    ["3–7 days", (d) => d >= 3 && d <= 7],
    ["8+ days", (d) => d >= 8],
  ];
  const convSpeed: BucketStat[] = speedDefs.map(([bucket, f]) => {
    const ls = wonInPeriod.filter((l) => {
      const c = kdate(l.createdAt), w = wonDay(l);
      if (!c || !w) return false;
      return f(Math.round((parseDay(w).getTime() - parseDay(c).getTime()) / 86_400_000));
    });
    return { bucket, count: ls.length, value: ls.reduce((s, l) => s + saleValue(l), 0) };
  });

  // hourly intake (created in period)
  const hourly: HourStat[] = Array.from({ length: 24 }, (_, hour) => ({ hour, leads: 0, won: 0 }));
  for (const l of createdIn) {
    const h = l.createdAt ? Number(hourFmt.format(new Date(l.createdAt))) % 24 : 0;
    hourly[h].leads++;
    if (hasBooking(l)) hourly[h].won++;
  }

  // weekday pattern
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const wd = new Map<number, WeekdayStat>();
  for (let i = 0; i < 7; i++) wd.set(i, { day: dayNames[i], leads: 0, won: 0, sales: 0 });
  for (const l of createdIn) {
    const c = kdate(l.createdAt)!;
    wd.get(dow(c))!.leads++;
  }
  for (const l of wonInPeriod) {
    const w = wonDay(l)!;
    const e = wd.get(dow(w))!;
    e.won++;
    e.sales += saleValue(l);
  }
  const weekday = [1, 2, 3, 4, 5, 6, 0].map((i) => wd.get(i)!); // Mon-first

  // category performance
  const catMap = new Map<string, { leads: number; won: number; revenue: number }>();
  for (const l of createdIn) {
    const cat = l.categoryTypeName || l.superCategory || "Other";
    const e = catMap.get(cat) ?? { leads: 0, won: 0, revenue: 0 };
    e.leads++;
    if (hasBooking(l)) {
      e.won++;
      e.revenue += saleValue(l);
    }
    catMap.set(cat, e);
  }
  const categorySplit: CategoryStat[] = [...catMap.entries()]
    .map(([category, v]) => ({
      category,
      leads: v.leads,
      won: v.won,
      convPct: v.leads ? Math.round((v.won / v.leads) * 1000) / 10 : 0,
      revenue: v.revenue,
    }))
    .sort((a, b) => b.leads - a.leads);

  // lost breakdown by derived disposal class
  const lostMap = new Map<string, { count: number; value: number }>();
  for (const l of lostInPeriod) {
    const cls = disposalClass(l, today);
    const e = lostMap.get(cls) ?? { count: 0, value: 0 };
    e.count++;
    e.value += saleValue(l);
    lostMap.set(cls, e);
  }
  const lostBreakdown: BucketStat[] = [...lostMap.entries()]
    .map(([bucket, v]) => ({ bucket, count: v.count, value: v.value }))
    .sort((a, b) => b.count - a.count);

  return {
    from: period.from,
    to: period.to,
    scope: scopePseudo ?? "team",
    leadRows,
    convSpeed,
    hourly,
    weekday,
    categorySplit,
    lostBreakdown,
  };
}

export { ownerOf, saleValue, addDays, cmpDay, daysInMonth };
