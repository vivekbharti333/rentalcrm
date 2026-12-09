import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { clearSession, istTime, loadSession } from "@/lib/session";
import type { PeriodPreset, SessionUser } from "@contracts/types";
import { SkeletonRows } from "@/components/dash/ui";
import HeaderBar from "@/components/dash/HeaderBar";
import KpiStrip from "@/components/dash/KpiStrip";
import TargetCards from "@/components/dash/TargetCards";
import TrendChart from "@/components/dash/TrendChart";
import FunnelChart from "@/components/dash/FunnelChart";
import SourcePanel from "@/components/dash/SourcePanel";
import FollowUpPanel from "@/components/dash/FollowUpPanel";
import AgentLeaderboard from "@/components/dash/AgentLeaderboard";
import AlertsPanel from "@/components/dash/AlertsPanel";
import SettingsSheet from "@/components/dash/SettingsSheet";
import LostAnalysis from "@/components/dash/LostAnalysis";
import ConvSpeedPanel from "@/components/dash/ConvSpeedPanel";

// Dashboard always lands on Today; other periods live in the header menu.
export default function Dashboard() {
  const navigate = useNavigate();
  const stored = loadSession();
  const [preset, setPreset] = useState<PeriodPreset>("today");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showSettings, setShowSettings] = useState(false);

  const token = stored?.sessionToken ?? "";
  const user: SessionUser | null = stored?.user ?? null;

  useEffect(() => {
    if (!stored) navigate("/login", { replace: true });
  }, [stored, navigate]);

  const input = useMemo(
    () => ({
      sessionToken: token,
      preset,
      from: preset === "custom" && from ? from : undefined,
      to: preset === "custom" && to ? to : undefined,
    }),
    [token, preset, from, to]
  );

  const isMgmt = !!user?.canViewTeam;
  const leaderboardRef = useRef<HTMLDivElement>(null);

  const team = trpc.crm.teamDashboard.useQuery(input, {
    enabled: !!token && isMgmt && (preset !== "custom" || (!!from && !!to)),
    refetchInterval: 60_000,
    retry: false,
  });
  const mine = trpc.crm.agentDashboard.useQuery(input, {
    enabled: !!token && !isMgmt && (preset !== "custom" || (!!from && !!to)),
    refetchInterval: 60_000,
    retry: false,
  });
  // Shared team board (leaderboard + attention alerts) — visible to every login.
  // Management already gets both inside teamDashboard; agents use this read-only feed.
  const lb = trpc.crm.leaderboard.useQuery(input, {
    enabled: !!token && !isMgmt && (preset !== "custom" || (!!from && !!to)),
    refetchInterval: 60_000,
    retry: false,
  });
  // deep-dive visuals for the current scope (lost analysis, conversion speed)
  const dd = trpc.crm.deepDive.useQuery(input, {
    enabled: !!token && (preset !== "custom" || (!!from && !!to)),
    retry: false,
  });

  // Expired session → back to login
  useEffect(() => {
    const err = team.error ?? mine.error ?? lb.error ?? dd.error;
    if (err?.data?.code === "UNAUTHORIZED") {
      clearSession();
      navigate("/login", { replace: true });
    }
  }, [team.error, mine.error, lb.error, dd.error, navigate]);

  if (!stored || !user) return null;

  const refresh = () => {
    if (isMgmt) team.refetch();
    else {
      mine.refetch();
      lb.refetch();
    }
    dd.refetch();
  };

  const active = isMgmt ? team : mine;
  const totals = isMgmt ? team.data?.totals : mine.data?.metrics;
  const targets = isMgmt ? team.data?.totals.targets : mine.data?.metrics.targets;
  const trend = isMgmt ? team.data?.teamTrend : mine.data?.metrics.trend;
  const followupM = isMgmt ? team.data?.totals : mine.data?.metrics;
  const sources = isMgmt ? team.data?.sourceSplit : mine.data?.metrics.leadsBySource;
  // Team board data: management reads it from teamDashboard, agents from the shared feed.
  const boardAgents = isMgmt ? team.data?.agents : lb.data?.agents;
  const boardAlerts = isMgmt ? team.data?.alerts : lb.data?.alerts;

  const syncIssue = !!(team.error || mine.error || lb.error || dd.error);

  return (
    <div className="mx-auto min-h-screen max-w-[1500px] px-4 pb-16 sm:px-6">
      <HeaderBar
        user={user}
        token={token}
        active="dashboard"
        syncIssue={syncIssue}
        period={{
          preset,
          from,
          to,
          onChange: (p, f, t) => {
            setPreset(p);
            if (f !== undefined) setFrom(f);
            if (t !== undefined) setTo(t);
          },
        }}
        onRefresh={refresh}
        onSettings={isMgmt ? () => setShowSettings(true) : undefined}
        onLeaderboard={() => leaderboardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
      />

      {/* ── body ───────────────────────────────────────────── */}
      {active.isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="panel p-4">
                <SkeletonRows n={2} />
              </div>
            ))}
          </div>
          <SkeletonRows n={8} />
        </div>
      ) : active.error ? (
        <div className="panel mx-auto mt-16 max-w-md p-6 text-center">
          <div className="text-sm text-red-600">{active.error.message}</div>
          <button
            onClick={refresh}
            className="mt-4 rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-700 hover:border-primary/50 hover:text-primary"
          >
            Retry
          </button>
        </div>
      ) : totals && targets ? (
        <div className="space-y-4">
          {boardAlerts && boardAlerts.length > 0 && <AlertsPanel alerts={boardAlerts} />}

          <KpiStrip t={totals} />
          <TargetCards targets={targets} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <TrendChart data={trend ?? []} />
            <FunnelChart
              funnel={
                isMgmt
                  ? (team.data?.funnel ?? [])
                  : [
                      { stage: "Received", count: mine.data!.metrics.leadsReceived, value: 0 },
                      { stage: "Won", count: mine.data!.metrics.wonCount, value: mine.data!.metrics.salesAmount },
                      { stage: "Lost", count: mine.data!.metrics.lostCount, value: 0 },
                      { stage: "In Follow-up", count: mine.data!.metrics.followupUniqueLeads, value: 0 },
                      ...mine.data!.metrics.pipeline.map((p) => ({
                        stage: p.status,
                        count: p.count,
                        value: 0,
                      })),
                    ]
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            {followupM && (
              <div className="xl:col-span-2">
                <FollowUpPanel m={followupM} />
              </div>
            )}
            <SourcePanel sources={sources ?? []} />
          </div>

          {/* ── deeper visuals: disposal + conversion speed ── */}
          {dd.data && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <LostAnalysis data={dd.data.lostBreakdown} />
              <ConvSpeedPanel data={dd.data.convSpeed} />
            </div>
          )}

          {/* Leaderboard — visible to every login; agents can open only their own row */}
          {boardAgents ? (
            <div ref={leaderboardRef} className="scroll-mt-20">
              <AgentLeaderboard
                agents={boardAgents}
                selected={null}
                viewerPseudo={user.pseudoName}
                canOpen={isMgmt ? undefined : (p) => p === user.pseudoName}
                onSelect={(p) => {
                  if (p && (isMgmt || p === user.pseudoName)) {
                    const q = preset === "custom" && from && to ? `?preset=custom&from=${from}&to=${to}` : `?preset=${preset}`;
                    navigate(`/agent/${encodeURIComponent(p)}${q}`);
                  }
                }}
              />
              {!isMgmt && lb.data && (
                <div className="mt-1 text-right text-[10px] text-slate-400">
                  CRM data as of {istTime(new Date(lb.data.fetchedAt))} IST
                </div>
              )}
            </div>
          ) : !isMgmt && lb.isLoading ? (
            <div ref={leaderboardRef} className="panel scroll-mt-20 p-4">
              <SkeletonRows n={5} />
            </div>
          ) : !isMgmt && lb.error ? (
            <div ref={leaderboardRef} className="panel scroll-mt-20 p-4 text-center text-[11px] text-slate-500">
              {lb.error.message}
            </div>
          ) : null}
        </div>
      ) : null}

      {showSettings && isMgmt && (
        <SettingsSheet
          sessionToken={token}
          onClose={() => setShowSettings(false)}
          onSaved={() => {
            team.refetch();
          }}
        />
      )}
    </div>
  );
}
