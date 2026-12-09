// CRM performance dashboard router: auth against the RYW CRM, metric aggregation,
// and target configuration (management only).

import { z } from "zod";
import crypto from "node:crypto";
import { createRouter, publicQuery } from "./middleware";
import { Errors } from "../contracts/errors";
import { env } from "./lib/env";
import {
  canViewTeam,
  crmLogin,
  isSalesExecutive,
  dropSession,
  fetchLeadUniverse,
  fetchTeamUniverse,
  getSession,
  saveSession,
  validateHandoff,
  type CrmSession,
} from "./crm/client";
import { computeAgentView, computeDeepDive, computeTeamMetrics, resolvePeriod } from "./crm/metrics";
import {
  deleteTargetRow,
  getAllTargetRows,
  getAppConfig,
  setConfigValue,
  upsertTargetRow,
} from "./queries/targets";
import type { LeaderboardResult, LoginResult, SessionUser } from "../contracts/types";

// ---- session tokens: HMAC-signed sid ----
function sign(sid: string): string {
  const mac = crypto.createHmac("sha256", env.appSecret || "ryw-local-secret").update(sid).digest("hex");
  return `${sid}.${mac}`;
}
function verify(token: string): string | null {
  const [sid, mac] = token.split(".");
  if (!sid || !mac) return null;
  const expect = crypto.createHmac("sha256", env.appSecret || "ryw-local-secret").update(sid).digest();
  const got = Buffer.from(mac, "hex");
  if (expect.length !== got.length || !crypto.timingSafeEqual(expect, got)) return null;
  return sid;
}

async function requireSession(token: string): Promise<CrmSession> {
  const sid = verify(token);
  const s = sid ? await getSession(sid) : null;
  if (!s) throw Errors.unauthorized("Session expired — please sign in again");
  return s;
}
function requireManagement(s: CrmSession) {
  if (!canViewTeam(s.user.roleType)) throw Errors.forbidden("Team view requires a management role");
}

const sessionInput = { sessionToken: z.string().min(10) };

// ---- one-time handoff codes for CRM → dashboard auto-login (Option B) ----
interface HandoffCode {
  sid: string;
  expiresAt: number;
}
const handoffCodes = new Map<string, HandoffCode>();
const HANDOFF_TTL_MS = 60_000;

function issueHandoffCode(sid: string): string {
  const code = crypto.randomBytes(24).toString("hex");
  handoffCodes.set(code, { sid, expiresAt: Date.now() + HANDOFF_TTL_MS });
  return code;
}
function consumeHandoffCode(code: string): string | null {
  const h = handoffCodes.get(code);
  handoffCodes.delete(code); // single-use, always consumed
  if (!h || h.expiresAt < Date.now()) return null;
  return h.sid;
}

const periodInput = z.object({
  ...sessionInput,
  preset: z.enum(["today", "yesterday", "week", "biweekly", "month", "custom"]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  agentPseudo: z.string().optional(),
  forceRefresh: z.boolean().optional(),
});

export const crmRouter = createRouter({
  login: publicQuery
    .input(z.object({ loginId: z.string().min(3), password: z.string().min(1) }))
    .mutation(async ({ input }): Promise<LoginResult> => {
      let crmUser;
      try {
        crmUser = await crmLogin(input.loginId, input.password);
      } catch (e) {
        throw Errors.unauthorized(e instanceof Error ? e.message : "CRM login failed");
      }
      const sid = crypto.randomUUID();
      const name = `${crmUser.firstName ?? ""} ${crmUser.lastName ?? ""}`.trim() || crmUser.loginId;
      const session: CrmSession = {
        sid,
        token: crmUser.token,
        user: {
          loginId: crmUser.loginId,
          name,
          pseudoName: crmUser.pseudoName || name,
          roleType: crmUser.roleType,
          adminId: crmUser.adminId ?? "",
          teamleaderId: crmUser.teamleaderId ?? "",
          superadminId: crmUser.superadminId ?? crmUser.loginId,
        },
        createdAt: Date.now(),
        cache: null,
      };
      await saveSession(session);
      const user: SessionUser = {
        ...session.user,
        canViewTeam: canViewTeam(session.user.roleType),
      };
      return { sessionToken: sign(sid), user };
    }),

  /**
   * Option B handoff: the CRM backend calls this server-to-server with the user's
   * CRM JWT + profile (the same fields doLogin returns). We verify the token live
   * against the CRM (the CRM rejects mismatched roleType, proving the role), then
   * return a single-use 60s code. The browser is redirected to /handoff?code=…
   * and exchanges it for a dashboard session. The JWT never touches the browser URL.
   */
  handoff: publicQuery
    .input(
      z.object({
        secret: z.string().min(8),
        jwt: z.string().min(20),
        profile: z.object({
          loginId: z.string().min(3),
          name: z.string().min(1),
          pseudoName: z.string().min(1),
          roleType: z.string().min(1),
          adminId: z.string().default(""),
          teamleaderId: z.string().default(""),
          superadminId: z.string().default(""),
        }),
      }),
    )
    .mutation(async ({ input }) => {
      // Shared-secret gate: only the CRM backend may request handoff codes.
      // (The CRM does not verify JWT signatures, so this secret is the real gate.)
      if (!env.handoffSecret) {
        throw Errors.internal("Handoff is not configured on the dashboard (set HANDOFF_SECRET)");
      }
      const a = Buffer.from(input.secret);
      const b = Buffer.from(env.handoffSecret);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        throw Errors.unauthorized("Invalid handoff secret");
      }
      // JWT expiry sanity check (payload is unverified; validity is proven live below)
      try {
        const payload = JSON.parse(Buffer.from(input.jwt.split(".")[1], "base64url").toString());
        if (typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) {
          throw Errors.unauthorized("CRM token expired — please sign in to the CRM again");
        }
        if (payload.sub && payload.sub !== input.profile.loginId) {
          throw Errors.unauthorized("Token/profile mismatch");
        }
      } catch (e) {
        // rethrow our own intentional app-errors, wrap anything else as malformed
        if (typeof e === "object" && e !== null && (e as { tag?: string }).tag === "app_error") throw e;
        throw Errors.unauthorized("Malformed CRM token");
      }
      const session: CrmSession = {
        sid: crypto.randomUUID(),
        token: input.jwt,
        user: {
          loginId: input.profile.loginId,
          name: input.profile.name,
          pseudoName: input.profile.pseudoName,
          roleType: input.profile.roleType,
          adminId: input.profile.adminId,
          teamleaderId: input.profile.teamleaderId,
          superadminId: input.profile.superadminId,
        },
        createdAt: Date.now(),
        cache: null,
      };
      const ok = await validateHandoff(session);
      if (!ok) throw Errors.unauthorized("CRM handoff validation failed");
      await saveSession(session);
      return { code: issueHandoffCode(session.sid) };
    }),

  /** Browser exchange: one-time handoff code → dashboard session token. */
  exchange: publicQuery
    .input(z.object({ code: z.string().min(20) }))
    .mutation(async ({ input }): Promise<LoginResult> => {
      const sid = consumeHandoffCode(input.code);
      const s = sid ? await getSession(sid) : null;
      if (!s) throw Errors.unauthorized("Handoff code invalid or expired — open the dashboard from the CRM again");
      return {
        sessionToken: sign(s.sid),
        user: { ...s.user, canViewTeam: canViewTeam(s.user.roleType) },
      };
    }),

  logout: publicQuery.input(z.object(sessionInput)).mutation(async ({ input }) => {
    const sid = verify(input.sessionToken);
    if (sid) await dropSession(sid);
    return { ok: true };
  }),

  me: publicQuery.input(z.object(sessionInput)).query(async ({ input }): Promise<SessionUser> => {
    const s = await requireSession(input.sessionToken);
    return { ...s.user, canViewTeam: canViewTeam(s.user.roleType) };
  }),

  // Team-level dashboard (management roles)
  teamDashboard: publicQuery.input(periodInput).query(async ({ input }) => {
    const s = await requireSession(input.sessionToken);
    requireManagement(s);
    const period = resolvePeriod(input.preset, input.from, input.to);
    const [{ universe, users }, targetRows, cfg] = await Promise.all([
      fetchLeadUniverse(s, input.forceRefresh ?? false),
      getAllTargetRows(),
      getAppConfig(),
    ]);
    const out = computeTeamMetrics(universe, users, period, targetRows, cfg);
    out.alerts = out.alerts.filter((a) => !a.agentOnly); // personal nudges stay private
    return out;
  }),

  /**
   * Shared team board for EVERY signed-in user (agents included): leaderboard
   * rows + attention alerts, nothing else. Agent-role sessions are served from
   * the shared team cache (warmed by management activity) since the CRM only
   * lets them pull their own book. Drill-down stays restricted: agentDashboard
   * and deepDive still require a management role for any agentPseudo that is
   * not the requester's own.
   */
  leaderboard: publicQuery.input(periodInput).query(async ({ input }): Promise<LeaderboardResult> => {
    const s = await requireSession(input.sessionToken);
    const period = resolvePeriod(input.preset, input.from, input.to);
    const force = canViewTeam(s.user.roleType) && (input.forceRefresh ?? false);
    const [tu, targetRows, cfg] = await Promise.all([
      fetchTeamUniverse(s, force),
      getAllTargetRows(),
      getAppConfig(),
    ]);
    if (!tu) {
      throw Errors.notFound("Team board isn't available yet — it appears once a manager opens the dashboard");
    }
    const team = computeTeamMetrics(tu.universe, tu.users, period, targetRows, cfg);
    // Personalized attention feed: management sees the whole team (minus
    // agent-private nudges); each agent sees only the alerts they own.
    const alerts = canViewTeam(s.user.roleType)
      ? team.alerts.filter((a) => !a.agentOnly)
      : team.alerts.filter((a) => a.pseudoName === s.user.pseudoName);
    return {
      from: team.from,
      to: team.to,
      fetchedAt: tu.fetchedAt,
      viewerPseudo: s.user.pseudoName,
      agents: team.agents,
      alerts,
    };
  }),

  // Agent-level dashboard (own data for agents; drill-down for management)
  agentDashboard: publicQuery.input(periodInput).query(async ({ input }) => {
    const s = await requireSession(input.sessionToken);
    const period = resolvePeriod(input.preset, input.from, input.to);
    const [{ universe, users }, targetRows, cfg] = await Promise.all([
      fetchLeadUniverse(s, input.forceRefresh ?? false),
      getAllTargetRows(),
      getAppConfig(),
    ]);
    let pseudo = s.user.pseudoName;
    let displayName = s.user.name;
    if (input.agentPseudo) {
      // Detail pages are private: only management may open another agent's;
      // an agent may pass exactly their own pseudo (self drill-down).
      if (input.agentPseudo !== s.user.pseudoName) requireManagement(s);
      pseudo = input.agentPseudo;
      const u = users.find((x) => (x.pseudoName ?? "").trim() === pseudo);
      displayName = u ? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() : pseudo;
    }
    return { period, metrics: computeAgentView(universe, pseudo, displayName, period, targetRows, cfg) };
  }),

  // Deep-dive: lead-level rows + performance visuals (team or single agent)
  deepDive: publicQuery.input(periodInput).query(async ({ input }) => {
    const s = await requireSession(input.sessionToken);
    const period = resolvePeriod(input.preset, input.from, input.to);
    const { universe, users } = await fetchLeadUniverse(s, input.forceRefresh ?? false);
    let scope: string | null = null;
    if (input.agentPseudo) {
      // Same privacy rule as agentDashboard: self is allowed, others need management.
      if (input.agentPseudo !== s.user.pseudoName) requireManagement(s);
      scope = input.agentPseudo;
    } else if (!canViewTeam(s.user.roleType)) {
      scope = s.user.pseudoName; // agents see only their own deep-dive
    }
    return computeDeepDive(universe, users, period, scope);
  }),

  // Agent registry for drill-down selector (management)
  agents: publicQuery.input(z.object(sessionInput)).query(async ({ input }) => {
    const s = await requireSession(input.sessionToken);
    requireManagement(s);
    const { users } = await fetchLeadUniverse(s);
    // Selector lists sales executive profiles only (web pseudo-accounts excluded)
    const map = new Map<string, { pseudoName: string; name: string; isWebBucket: boolean }>();
    for (const u of users) {
      if (!isSalesExecutive(u.roleType)) continue;
      const pseudo = (u.pseudoName ?? "").trim();
      if (!pseudo) continue;
      const isWebBucket = /web/i.test(pseudo) || ["Rome Your Way", "Nauti Amigo"].includes(pseudo);
      if (isWebBucket) continue;
      map.set(pseudo, {
        pseudoName: pseudo,
        name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || pseudo,
        isWebBucket: false,
      });
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }),

  // ---- target configuration (management) ----
  getTargetConfig: publicQuery.input(z.object(sessionInput)).query(async ({ input }) => {
    const s = await requireSession(input.sessionToken);
    requireManagement(s);
    const [rows, cfg] = await Promise.all([getAllTargetRows(), getAppConfig()]);
    return { rows, config: cfg };
  }),

  saveTarget: publicQuery
    .input(
      z.object({
        ...sessionInput,
        agentPseudo: z.string().min(1),
        month: z.string().regex(/^(default|\d{4}-\d{2})$/),
        daily: z.number().int().min(0),
        weekly: z.number().int().min(0),
        biweekly: z.number().int().min(0),
        monthly: z.number().int().min(0),
      }),
    )
    .mutation(async ({ input }) => {
      const s = await requireSession(input.sessionToken);
      requireManagement(s);
      await upsertTargetRow({
        agentPseudo: input.agentPseudo,
        month: input.month,
        daily: input.daily,
        weekly: input.weekly,
        biweekly: input.biweekly,
        monthly: input.monthly,
      });
      return { ok: true };
    }),

  deleteTarget: publicQuery
    .input(z.object({ ...sessionInput, agentPseudo: z.string().min(1), month: z.string() }))
    .mutation(async ({ input }) => {
      const s = await requireSession(input.sessionToken);
      requireManagement(s);
      await deleteTargetRow(input.agentPseudo, input.month);
      return { ok: true };
    }),

  saveConfig: publicQuery
    .input(
      z.object({
        ...sessionInput,
        weekOffDay: z.number().int().min(0).max(6),
        defaultTargets: z.object({
          daily: z.number().int().min(0),
          weekly: z.number().int().min(0),
          biweekly: z.number().int().min(0),
          monthly: z.number().int().min(0),
        }),
        teamTargets: z
          .object({
            daily: z.number().int().min(0),
            weekly: z.number().int().min(0),
            biweekly: z.number().int().min(0),
            monthly: z.number().int().min(0),
          })
          .nullable()
          .optional(),
      }),
    )
    .mutation(async ({ input }) => {
      const s = await requireSession(input.sessionToken);
      requireManagement(s);
      await setConfigValue("weekOffDay", String(input.weekOffDay));
      await setConfigValue("defaultTargets", JSON.stringify(input.defaultTargets));
      await setConfigValue(
        "teamTargets",
        input.teamTargets ? JSON.stringify(input.teamTargets) : "",
      );
      return { ok: true };
    }),
});
