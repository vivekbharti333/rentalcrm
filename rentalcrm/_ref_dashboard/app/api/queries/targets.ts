// Drizzle queries for target configuration tables.

import { eq, and } from "drizzle-orm";
import { getDb } from "./connection";
import { agentTargets, appConfig } from "@db/schema";
import type { AppConfig, TargetConfigRow } from "../../contracts/types";

export const DEFAULT_TARGETS = { daily: 12000, weekly: 72000, biweekly: 144000, monthly: 288000 };

export async function getAllTargetRows(): Promise<TargetConfigRow[]> {
  const rows = await getDb().select().from(agentTargets);
  return rows.map((r) => ({
    agentPseudo: r.agentPseudo,
    month: r.month,
    daily: r.daily,
    weekly: r.weekly,
    biweekly: r.biweekly,
    monthly: r.monthly,
  }));
}

export async function upsertTargetRow(row: TargetConfigRow): Promise<void> {
  await getDb()
    .insert(agentTargets)
    .values({
      agentPseudo: row.agentPseudo,
      month: row.month,
      daily: row.daily,
      weekly: row.weekly,
      biweekly: row.biweekly,
      monthly: row.monthly,
    })
    .onDuplicateKeyUpdate({
      set: { daily: row.daily, weekly: row.weekly, biweekly: row.biweekly, monthly: row.monthly },
    });
}

export async function deleteTargetRow(agentPseudo: string, month: string): Promise<void> {
  await getDb()
    .delete(agentTargets)
    .where(and(eq(agentTargets.agentPseudo, agentPseudo), eq(agentTargets.month, month)));
}

export async function getAppConfig(): Promise<AppConfig> {
  const rows = await getDb().select().from(appConfig);
  const map = new Map(rows.map((r) => [r.configKey, r.configValue]));
  let def = DEFAULT_TARGETS;
  try {
    const raw = map.get("defaultTargets");
    if (raw) def = { ...DEFAULT_TARGETS, ...JSON.parse(raw) };
  } catch {
    /* keep defaults */
  }
  let team: AppConfig["teamTargets"] = null;
  try {
    const raw = map.get("teamTargets");
    if (raw) team = { ...DEFAULT_TARGETS, ...JSON.parse(raw) };
  } catch {
    team = null;
  }
  return {
    weekOffDay: Number(map.get("weekOffDay") ?? "0"), // Sunday
    defaultTargets: def,
    teamTargets: team,
  };
}

export async function setConfigValue(key: string, value: string): Promise<void> {
  await getDb()
    .insert(appConfig)
    .values({ configKey: key, configValue: value })
    .onDuplicateKeyUpdate({ set: { configValue: value } });
}
