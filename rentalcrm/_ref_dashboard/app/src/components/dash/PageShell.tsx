import { useEffect, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { loadSession } from "@/lib/session";
import type { SessionUser } from "@contracts/types";
import HeaderBar, { type HeaderPeriod } from "./HeaderBar";

export function useRequireSession(): { token: string; user: SessionUser } | null {
  const navigate = useNavigate();
  const stored = loadSession();
  useEffect(() => {
    if (!stored) navigate("/login", { replace: true });
  }, [stored, navigate]);
  return stored ? { token: stored.sessionToken, user: stored.user } : null;
}

export default function PageShell({
  active,
  title,
  subtitle,
  period,
  syncIssue = false,
  onRefresh,
  children,
}: {
  active: "dashboard" | "leads" | "agent";
  title: ReactNode;
  subtitle?: ReactNode;
  period?: HeaderPeriod;
  syncIssue?: boolean;
  onRefresh?: () => void;
  children: ReactNode;
}) {
  const sess = useRequireSession();
  if (!sess) return null;

  return (
    <div className="mx-auto min-h-screen max-w-[1500px] px-4 pb-16 sm:px-6">
      <HeaderBar user={sess.user} token={sess.token} active={active} syncIssue={syncIssue} period={period} onRefresh={onRefresh} />
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-lg font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <span className="text-xs text-slate-500">{subtitle}</span>}
      </div>
      {children}
    </div>
  );
}
