// Persistence for the true "changed TO WON" day per lead.
//
// Why this exists: the CRM only exposes changeStatusDate — the date of the
// LATEST status change of any kind. When a booking progresses WON → ASSIGNED
// (or is re-assigned), that date is overwritten and the real conversion day is
// lost. For daily sales incentives the conversion must stay pinned to the day
// the lead became WON, so we record it ourselves the first time we see a lead
// sitting in the won list with status WON, and we accept manual overrides from
// management audits for leads whose conversion day predates our observation.

import { sql } from "drizzle-orm";
import { getDb } from "./connection";
import { leadWonDates } from "@db/schema";

let ensured = false;
async function ensureTable(): Promise<void> {
  if (ensured) return;
  await getDb().execute(sql`
    CREATE TABLE IF NOT EXISTS lead_won_dates (
      lead_id INT PRIMARY KEY,
      won_date VARCHAR(10) NOT NULL,
      source VARCHAR(16) NOT NULL DEFAULT 'observed',
      note VARCHAR(300) NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  ensured = true;
}

export interface WonDateRow {
  wonDate: string;
  source: string;
}

/** All known won-date determinations (override + observed). */
export async function getWonDateMap(): Promise<Map<number, WonDateRow>> {
  try {
    await ensureTable();
    const rows = await getDb().select().from(leadWonDates);
    return new Map(rows.map((r) => [r.leadId, { wonDate: r.wonDate, source: r.source }]));
  } catch (e) {
    // Never break the dashboard over the annotation store — callers fall back
    // to the proxy rule.
    console.warn("[won-dates] read failed:", (e as Error)?.message);
    return new Map();
  }
}

/**
 * Record leads seen in the won list with status WON. Insert-once: the first
 * observation pins the conversion day; later status changes (WON → ASSIGNED)
 * can no longer move it. wonDay = the lead's changeStatusDate day at first
 * sight (for a WON-status lead that IS the →WON transition day).
 */
export async function observeWonLeads(entries: { leadId: number; wonDate: string }[]): Promise<void> {
  if (!entries.length) return;
  try {
    await ensureTable();
    await getDb()
      .insert(leadWonDates)
      .values(entries.map((e) => ({ leadId: e.leadId, wonDate: e.wonDate, source: "observed" })))
      .onDuplicateKeyUpdate({ set: { leadId: sql`lead_id` } }); // no-op: keep first observation
  } catch (e) {
    console.warn("[won-dates] observe failed:", (e as Error)?.message);
  }
}

/** Manual correction from a management audit. Overrides any observation. */
export async function setWonDateOverride(leadId: number, wonDate: string, note: string): Promise<void> {
  await ensureTable();
  await getDb()
    .insert(leadWonDates)
    .values({ leadId, wonDate, source: "override", note })
    .onDuplicateKeyUpdate({ set: { wonDate, source: "override", note } });
}
