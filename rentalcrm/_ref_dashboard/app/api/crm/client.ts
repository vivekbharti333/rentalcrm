// Client for the Rome Your Way CRM backend (Java Spring at /rentalcrm/).
// Server-to-server only — the CRM API does not allow browser CORS.

import { deleteSession, loadLiveSessions, loadSession, persistSession, pruneExpiredSessions } from "../queries/sessions";

const CRM_BASE = "https://romeyourway.work/rentalcrm/";

export interface CrmLoginPayload {
  token: string;
  loginId: string;
  firstName: string;
  lastName: string;
  pseudoName: string;
  roleType: string;
  adminId: string;
  teamleaderId: string;
  superadminId: string;
  respCode: number;
  respMesg: string;
}

export interface CrmLead {
  id: number;
  bookingId: string;
  categoryTypeName: string | null;
  superCategory: string | null;
  category: string | null;
  subCategory: string | null;
  pickupDateTime: number | null;
  customeName: string | null;
  customerMobile: string | null;
  totalAmount: number | null;
  actualAmount: number | null;
  bookingAmount: number | null;
  bookingAmountWithGst: number | null;
  balanceAmount: number | null;
  balanceAmountWithGst: number | null;
  gstAmount: number | null;
  pseudoName: string | null;
  createdBy: string | null;
  createdByName: string | null;
  status: string | null;
  secondStatus: string | null;
  leadOrigine: string | null;
  leadType: string | null;
  nextFollowupDate: number | null;
  createdAt: number | null;
  updatedAt: number | null;
  changeStatusDate: number | null;
  vendorName: string | null;
  remarks: string | null;
  lostReason?: string | null;
  lostRemark?: string | null;
  /** Follow-up stage assigned at fetch time from getFollowupLeadList(requestedFor=...). */
  fuStage?: "Follow-up 1" | "Follow-up 2" | "Follow-up 3" | "Pending Closure";
  /** All CRM follow-up tabs this lead appears in (Follow-up 3 ⊆ Pending Closure, so a lead can be in two tabs). */
  fuStages?: NonNullable<CrmLead["fuStage"]>[];
  /** True when the row came from getWonLeadList (the CRM's own won/booking definition). */
  inWonList?: boolean;
  /**
   * The day the status changed TO WON (YYYY-MM-DD, Asia/Kolkata) — the
   * incentive-attribution day. Resolved at fetch time from: manual override →
   * our own observation log → status=WON's changeStatusDate → the earlier of
   * updatedAt/changeStatusDate (proxy for leads that already moved to ASSIGNED).
   */
  wonDate?: string;
  [k: string]: unknown;
}

export interface CrmUser {
  loginId: string;
  firstName: string;
  lastName: string;
  pseudoName: string;
  roleType: string;
  [k: string]: unknown;
}

interface CrmResponse<T> {
  payload?: T;
  listPayload?: T[];
  responseCode: number | string;
  responseMessage?: string;
  totalNumber?: number;
}

// The CRM host is chronically slow (measured 10-25s per call, occasional full
// timeouts). Without a fetch timeout a hung CRM call would pin a dashboard
// request forever; 45s covers the slowest observed healthy responses while a
// single retry rides over transient drops.
const CRM_TIMEOUT_MS = 45_000;

async function crmPostOnce<T>(
  endpoint: string,
  payload: Record<string, unknown>,
  token?: string,
): Promise<CrmResponse<T>> {
  const res = await fetch(CRM_BASE + endpoint, {
    method: "POST",
    signal: AbortSignal.timeout(CRM_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      // Cloudflare blocks bare server-side signatures (error 1010); mirror the
      // CRM Angular app's own request shape so server-side calls pass through.
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      Referer: "https://romeyourway.work/",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ payload }),
  });
  if (!res.ok) {
    throw new Error(`CRM ${endpoint} HTTP ${res.status}`);
  }
  const data = (await res.json()) as CrmResponse<T>;
  const code = Number(data.responseCode);
  // 204 = no data — return empty rather than throwing
  if (code === 204) {
    return { ...data, listPayload: [], payload: undefined } as CrmResponse<T>;
  }
  if (code !== 200) {
    throw new Error(`CRM ${endpoint} code ${data.responseCode}: ${data.responseMessage ?? ""}`);
  }
  return data;
}

async function crmPost<T>(
  endpoint: string,
  payload: Record<string, unknown>,
  token?: string,
): Promise<CrmResponse<T>> {
  try {
    return await crmPostOnce<T>(endpoint, payload, token);
  } catch (e) {
    const msg = (e as Error)?.message ?? "";
    // 4xx = the request itself is wrong (auth, shape) — retrying cannot help.
    if (/HTTP 4\d\d/.test(msg) || /code 4\d\d/.test(msg)) throw e;
    console.warn(`[crm] ${endpoint} failed (${msg || e}); retrying once…`);
    return crmPostOnce<T>(endpoint, payload, token);
  }
}

export async function crmLogin(loginId: string, password: string): Promise<CrmLoginPayload> {
  const data = await crmPost<CrmLoginPayload>("doLogin", { loginId, password });
  const p = (data as unknown as { payload: CrmLoginPayload }).payload;
  if (!p || !p.token) throw new Error("Invalid CRM credentials");
  return p;
}

export interface CrmSession {
  sid: string;
  token: string;
  user: {
    loginId: string;
    name: string;
    pseudoName: string;
    roleType: string;
    adminId: string;
    teamleaderId: string;
    superadminId: string;
  };
  createdAt: number;
  cache: { fetchedAt: number; universe: CrmLead[]; users: CrmUser[] } | null;
}

// Session store: in-memory Map as the fast layer, MySQL as the durable layer
// (api/queries/sessions.ts). Restarts no longer log anyone out.
const sessions = new Map<string, CrmSession>();
let pruned = false;

export async function saveSession(s: CrmSession) {
  sessions.set(s.sid, s);
  if (!pruned) {
    pruned = true;
    void pruneExpiredSessions();
  }
  await persistSession({ sid: s.sid, token: s.token, user: s.user, createdAt: s.createdAt });
}
export async function getSession(sid: string): Promise<CrmSession | null> {
  let s = sessions.get(sid) ?? null;
  if (!s) {
    // Cold start after a restart — rehydrate from MySQL.
    const stored = await loadSession(sid);
    if (stored) {
      s = { ...stored, cache: null };
      sessions.set(sid, s);
    }
  }
  if (!s) return null;
  // CRM JWT lives 12h; expire our session at 11h to be safe
  if (Date.now() - s.createdAt > 11 * 3600 * 1000) {
    sessions.delete(sid);
    void deleteSession(sid);
    return null;
  }
  return s;
}
export async function dropSession(sid: string) {
  sessions.delete(sid);
  await deleteSession(sid);
}

/**
 * Live sessions a team-universe refresh may ride on. After a cold start the
 * memory Map is nearly empty, so merge in the persisted live sessions too.
 */
async function liveSessions(): Promise<CrmSession[]> {
  const bySid = new Map<string, CrmSession>(sessions);
  for (const stored of await loadLiveSessions()) {
    if (!bySid.has(stored.sid)) bySid.set(stored.sid, { ...stored, cache: null });
  }
  return [...bySid.values()];
}

const MGMT_ROLES = new Set(["SUPERADMIN", "ADMIN", "TEAM_LEADER", "TEAM LEADER"]);

// The CRM uses both "SALE EXECUTIVE" and "SALE_EXECUTIVE" spellings — normalize.
export const isSalesExecutive = (roleType: string | null | undefined): boolean =>
  (roleType ?? "").replace(/[_\s]+/g, " ").trim().toUpperCase() === "SALE EXECUTIVE";
export function canViewTeam(roleType: string) {
  return MGMT_ROLES.has(roleType);
}

function roleScopedPayload(s: CrmSession, extra: Record<string, unknown> = {}) {
  const u = s.user;
  const base: Record<string, unknown> = {
    requestedFor: "ALL",
    roleType: u.roleType,
    superadminId: u.superadminId,
    allData: true, // CRM lead endpoints 400 without this flag
    ...extra,
  };
  if (u.roleType !== "SUPERADMIN") {
    base.adminId = u.adminId;
    if (u.roleType === "TEAM_LEADER" || u.roleType === "TEAM LEADER") base.teamleaderId = u.loginId;
    if (!MGMT_ROLES.has(u.roleType)) base.createdBy = u.loginId;
  } else {
    base.adminId = u.adminId;
  }
  return base;
}

async function listEndpoint(s: CrmSession, ep: string, payload: Record<string, unknown>): Promise<CrmLead[]> {
  const d = await crmPost<CrmLead>(ep, payload, s.token);
  return d.listPayload ?? [];
}

export async function fetchUsers(s: CrmSession): Promise<CrmUser[]> {
  try {
    const d = await crmPost<CrmUser>(
      "getUserDetails",
      roleScopedPayload(s, { createdBy: s.user.loginId }),
      s.token,
    );
    return d.listPayload ?? [];
  } catch {
    return [];
  }
}

/**
 * Handoff sanity check. The CRM rejects (HTTP error / code ≠ 200) a scoped
 * getUserDetails call whose payload.roleType doesn't match the token owner's
 * real role, so any clean response confirms the claimed identity/role is real.
 * Token authenticity itself is guarded by the shared HANDOFF_SECRET — the CRM
 * does not verify JWT signatures, so the secret is the actual gate.
 *
 * Non-management roles can't call getUserDetails at all (the CRM 400s with a
 * null userList), so agents prove liveness with a scoped getAllLeadList call —
 * the endpoint their dashboard sessions actually use.
 */
export async function validateHandoff(s: CrmSession): Promise<boolean> {
  try {
    await crmPost<CrmUser>(
      "getUserDetails",
      roleScopedPayload(s, { createdBy: s.user.loginId }),
      s.token,
    );
    return true;
  } catch {
    if (canViewTeam(s.user.roleType)) return false;
  }
  try {
    await crmPost<CrmLead>("getAllLeadList", roleScopedPayload(s), s.token);
    return true;
  } catch {
    return false;
  }
}

// ---- shared team-wide universe cache --------------------------------------
// Agent-role sessions can only pull their own book from the CRM, so the
// team-wide view (leaderboard, attention alerts) is shared: any management
// fetch also warms this cache, and non-management viewers are served from it
// (refreshed via the freshest live management session, stale-served otherwise).
export interface TeamUniverse {
  fetchedAt: number;
  universe: CrmLead[];
  users: CrmUser[];
}
let teamCache: TeamUniverse | null = null;
const TEAM_CACHE_TTL_MS = 120_000;

/** SUPERADMIN/ADMIN fetches warm the shared team cache (team-leader scope stays private). */
function warmTeamCache(s: CrmSession, r: { universe: CrmLead[]; users: CrmUser[] }) {
  if (s.user.roleType === "SUPERADMIN" || s.user.roleType === "ADMIN") {
    teamCache = { fetchedAt: Date.now(), universe: r.universe, users: r.users };
  }
}

/**
 * Team-wide universe for the shared leaderboard. The CRM's list endpoints
 * return the same account-wide data to every authenticated token (verified
 * live: SUPERADMIN and SALE_EXECUTIVE get byte-identical lists), so a refresh
 * can ride any live session — management preferred for the user registry
 * (agents 400 on getUserDetails; their cached users list is preserved).
 * Returns null only when the cache has never been warmed.
 */
export async function fetchTeamUniverse(s: CrmSession, force = false): Promise<TeamUniverse | null> {
  if (!force && teamCache && Date.now() - teamCache.fetchedAt < TEAM_CACHE_TTL_MS) {
    return teamCache;
  }
  const live = (x: CrmSession) => Date.now() - x.createdAt < 11 * 3600 * 1000;
  const rank = (x: CrmSession) =>
    x.user.roleType === "SUPERADMIN" ? 0 : x.user.roleType === "ADMIN" ? 1 : canViewTeam(x.user.roleType) ? 2 : 3;
  const best = (await liveSessions())
    .filter((x) => x.sid !== s.sid && live(x))
    .sort((a, b) => rank(a) - rank(b))[0];
  const mgr = canViewTeam(s.user.roleType) ? s : (best ?? s);
  try {
    const r = await fetchLeadUniverse(mgr, force && mgr.sid === s.sid);
    const users = r.users.length ? r.users : (teamCache?.users ?? r.users);
    teamCache = { fetchedAt: Date.now(), universe: r.universe, users };
    return teamCache;
  } catch (e) {
    console.warn("[crm] team-universe refresh failed:", (e as Error)?.message ?? e);
  }
  return teamCache; // stale is better than nothing; null when never warmed
}

// Pull the full lead universe for this account and cache it briefly.
export async function fetchLeadUniverse(s: CrmSession, force = false): Promise<{ universe: CrmLead[]; users: CrmUser[] }> {
  if (!force && s.cache && Date.now() - s.cache.fetchedAt < 60_000) {
    return s.cache;
  }
  const wide = { firstDate: "2025-01-01", lastDate: kolkataTodayPlus(2) };

  const FU_STAGES: [string, CrmLead["fuStage"]][] = [
    ["FOLLOWUP_ONE", "Follow-up 1"],
    ["FOLLOWUP_TWO", "Follow-up 2"],
    ["FOLLOWUP_THREE", "Follow-up 3"],
    // CRM's 4th follow-up tab ("Pending Closure") is served under FOLLOWUP_END —
    // confirmed against the CRM Angular bundle + live API (PENDING_CLOSURE returns 0).
    ["FOLLOWUP_END", "Pending Closure"],
  ];

  const jobs: Promise<[string, CrmLead[]] | [string, CrmUser[]]>[] = [
    listEndpoint(s, "getAllLeadList", roleScopedPayload(s)).then((r) => ["all", r]),
    listEndpoint(s, "getWonLeadList", roleScopedPayload(s, { requestedFor: "CUSTOM", ...wide })).then(
      (r) => ["won", r.map((l) => ({ ...l, inWonList: true }))] as [string, CrmLead[]],
    ),
    ...["LOST", "ASSIGNED", "HOT"].map((st) =>
      listEndpoint(s, "getLeadListByStatus", roleScopedPayload(s, { status: st })).then((r) => [`st:${st}`, r] as [string, CrmLead[]]),
    ),
    ...FU_STAGES.map(([req, stage]) =>
      listEndpoint(s, "getFollowupLeadList", { requestedFor: req, superadminId: s.user.superadminId, allData: true })
        .then((r) => [`fu:${stage}`, r.map((l) => ({ ...l, fuStage: stage }))] as [string, CrmLead[]]),
    ),
    ...["PENDING_PAYMENT", "IMPORTANT"].map((ss) =>
      listEndpoint(s, "getLeadListBySecondStatus", roleScopedPayload(s, { secondStatus: ss })).then((r) => [`ss:${ss}`, r] as [string, CrmLead[]]),
    ),
    fetchUsers(s).then((r) => ["users", r] as [string, CrmUser[]]),
  ];

  const settled = await Promise.allSettled(jobs);
  settled.forEach((r, i) => {
    if (r.status === "rejected") {
      // A dropped bucket silently skews every metric — make it visible in logs.
      console.warn(`[crm] lead-universe bucket #${i} failed:`, (r.reason as Error)?.message ?? r.reason);
    }
  });
  const byId = new Map<number, CrmLead>();
  let users: CrmUser[] = [];
  for (const r of settled) {
    if (r.status !== "fulfilled") continue;
    const [tag, list] = r.value;
    if (tag === "users") {
      users = list as CrmUser[];
      continue;
    }
    for (const lead of list as CrmLead[]) {
      if (!lead || typeof lead.id !== "number") continue;
      const existing = byId.get(lead.id);
      // merge: keep latest copy, but never lose the follow-up stage / won-list annotations
      const fuStage = lead.fuStage ?? existing?.fuStage;
      const fuStages = [...new Set([...(existing?.fuStages ?? []), ...(lead.fuStage ? [lead.fuStage] : [])])];
      const inWonList = lead.inWonList ?? existing?.inWonList;
      byId.set(lead.id, {
        ...existing,
        ...lead,
        ...(fuStage ? { fuStage } : {}),
        ...(fuStages.length ? { fuStages } : {}),
        ...(inWonList ? { inWonList } : {}),
      });
    }
  }
  const universe = [...byId.values()];
  await annotateWonDates(universe);
  s.cache = { fetchedAt: Date.now(), universe, users };
  warmTeamCache(s, s.cache);
  return s.cache;
}

const kDay = (ms?: number | null): string | null =>
  ms
    ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(
        new Date(ms),
      )
    : null;

/**
 * Pin every won-list lead to its true "changed TO WON" day.
 * Resolution order: manual override → our observation log → status WON uses
 * changeStatusDate (its last change IS the →WON transition) → for leads that
 * already moved on (ASSIGNED …), the earlier of updatedAt/changeStatusDate —
 * the last pre-assignment edit is almost always the moment amounts were
 * entered at winning; the assignment itself never touches updatedAt.
 * Every lead currently sitting in WON is also logged (insert-once) so a future
 * WON → ASSIGNED move can never shift its conversion day again.
 */
async function annotateWonDates(universe: CrmLead[]): Promise<void> {
  const wonLeads = universe.filter((l) => l.inWonList === true);
  if (!wonLeads.length) return;
  const { getWonDateMap, observeWonLeads } = await import("../queries/wonDates");
  const known = await getWonDateMap();
  const fresh: { leadId: number; wonDate: string }[] = [];
  for (const l of wonLeads) {
    const k = known.get(l.id);
    if (k) {
      l.wonDate = k.wonDate;
      continue;
    }
    if (l.status === "WON") {
      const d = kDay(l.changeStatusDate);
      if (d) {
        l.wonDate = d;
        fresh.push({ leadId: l.id, wonDate: d });
        continue;
      }
    }
    const c = kDay(l.changeStatusDate);
    const u = kDay(l.updatedAt);
    l.wonDate = u && c ? (u < c ? u : c) : (c ?? u ?? kDay(l.createdAt) ?? undefined);
  }
  await observeWonLeads(fresh);
}

function kolkataTodayPlus(days: number): string {
  const d = new Date(Date.now() + days * 86400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}
