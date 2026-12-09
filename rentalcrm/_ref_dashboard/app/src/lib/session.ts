// Session storage + shared formatters.

import type { SessionUser } from "@contracts/types";

const KEY = "ryw.session";

export interface StoredSession {
  sessionToken: string;
  user: SessionUser;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    return s.sessionToken ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(s: StoredSession) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

export const inr = (n: number): string =>
  "₹" + Math.round(n).toLocaleString("en-IN");

export const pct = (n: number): string => `${n}%`;

export function istTime(d?: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(d ?? new Date());
}

export function istDate(): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());
}
