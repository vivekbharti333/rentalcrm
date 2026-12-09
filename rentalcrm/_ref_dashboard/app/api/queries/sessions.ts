// Persistence for dashboard login sessions.
//
// Why this exists: sessions used to live in an in-memory Map only, so every
// server restart (deploy, crash, platform respawn of the dev server) logged
// EVERY user out — the "login is not happening" complaint. The CRM JWT inside
// a session is valid for 12h on the CRM's side no matter how often we restart,
// so persisting it here makes logins survive restarts. The per-session lead
// cache stays memory-only (it is large and short-lived by design).

import { sql } from "drizzle-orm";
import { getDb } from "./connection";
import { crmSessions } from "@db/schema";

export interface StoredSession {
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
}

let ensured = false;
async function ensureTable(): Promise<void> {
  if (ensured) return;
  await getDb().execute(sql`
    CREATE TABLE IF NOT EXISTS crm_sessions (
      sid VARCHAR(64) PRIMARY KEY,
      token TEXT NOT NULL,
      user_json TEXT NOT NULL,
      created_at_ms BIGINT NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  ensured = true;
}

/** Persist (insert or refresh) a session. Failures are logged, never thrown —
 *  login must still work if the DB hiccups; the in-memory Map is the fallback. */
export async function persistSession(s: StoredSession): Promise<void> {
  try {
    await ensureTable();
    await getDb()
      .insert(crmSessions)
      .values({ sid: s.sid, token: s.token, userJson: JSON.stringify(s.user), createdAtMs: s.createdAt })
      .onDuplicateKeyUpdate({
        set: { token: s.token, userJson: JSON.stringify(s.user), createdAtMs: s.createdAt },
      });
  } catch (e) {
    console.warn("[sessions] persist failed:", (e as Error)?.message);
  }
}

/** Load one session by sid; null when missing or unparseable. */
export async function loadSession(sid: string): Promise<StoredSession | null> {
  try {
    await ensureTable();
    const rows = await getDb().select().from(crmSessions).where(sql`sid = ${sid}`).limit(1);
    const r = rows[0];
    if (!r) return null;
    return { sid: r.sid, token: r.token, user: JSON.parse(r.userJson), createdAt: r.createdAtMs };
  } catch (e) {
    console.warn("[sessions] load failed:", (e as Error)?.message);
    return null;
  }
}

/** All sessions still inside the CRM JWT lifetime (11h safety margin). */
export async function loadLiveSessions(): Promise<StoredSession[]> {
  try {
    await ensureTable();
    const cutoff = Date.now() - 11 * 3600 * 1000;
    const rows = await getDb().select().from(crmSessions).where(sql`created_at_ms > ${cutoff}`);
    return rows.map((r) => ({ sid: r.sid, token: r.token, user: JSON.parse(r.userJson), createdAt: r.createdAtMs }));
  } catch (e) {
    console.warn("[sessions] list failed:", (e as Error)?.message);
    return [];
  }
}

export async function deleteSession(sid: string): Promise<void> {
  try {
    await ensureTable();
    await getDb().delete(crmSessions).where(sql`sid = ${sid}`);
  } catch (e) {
    console.warn("[sessions] delete failed:", (e as Error)?.message);
  }
}

/** Housekeeping: drop rows older than the JWT lifetime so the table stays small. */
export async function pruneExpiredSessions(): Promise<void> {
  try {
    await ensureTable();
    const cutoff = Date.now() - 12 * 3600 * 1000;
    await getDb().delete(crmSessions).where(sql`created_at_ms < ${cutoff}`);
  } catch (e) {
    console.warn("[sessions] prune failed:", (e as Error)?.message);
  }
}
