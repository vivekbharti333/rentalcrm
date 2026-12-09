import { useEffect, useMemo } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { clearSession } from "@/lib/session";
import PageShell, { useRequireSession } from "@/components/dash/PageShell";
import { usePeriod } from "@/components/dash/PeriodPicker";
import { SkeletonRows } from "@/components/dash/ui";
import KpiStrip from "@/components/dash/KpiStrip";
import TargetCards from "@/components/dash/TargetCards";
import TrendChart from "@/components/dash/TrendChart";
import SourcePanel from "@/components/dash/SourcePanel";
import FollowUpPanel from "@/components/dash/FollowUpPanel";
import ConvSpeedPanel from "@/components/dash/ConvSpeedPanel";
import HourlyHeatmap from "@/components/dash/HourlyHeatmap";
import LostAnalysis from "@/components/dash/LostAnalysis";
import { CategoryMix } from "@/components/dash/CategoryMix";
import LeadTable from "@/components/dash/LeadTable";

export default function AgentDetail() {
  const { pseudo = "" } = useParams();
  const sess = useRequireSession();
  const navigate = useNavigate();
  const location = useLocation();
  const { preset, from, to, setPeriod, valid } = usePeriod();

  // Non-management users can only view themselves — if the URL points at
  // another agent, bounce them to their own page (period params preserved).
  const isMgmt = !!sess?.user.canViewTeam;
  useEffect(() => {
    if (sess && !sess.user.canViewTeam) {
      const own = sess.user.pseudoName;
      if (pseudo && pseudo !== own) {
        navigate(`/agent/${encodeURIComponent(own)}${location.search}`, { replace: true });
      }
    }
  }, [sess, pseudo, location.search, navigate]);
  const effectivePseudo = isMgmt ? pseudo : sess?.user.pseudoName ?? pseudo;

  const base = useMemo(
    () => ({
      sessionToken: sess?.token ?? "",
      preset,
      from: preset === "custom" ? from : undefined,
      to: preset === "custom" ? to : undefined,
    }),
    [sess?.token, preset, from, to]
  );

  const metrics = trpc.crm.agentDashboard.useQuery(
    { ...base, agentPseudo: effectivePseudo },
    { enabled: !!sess && valid && !!effectivePseudo, retry: false }
  );
  const dd = trpc.crm.deepDive.useQuery(
    { ...base, agentPseudo: effectivePseudo },
    { enabled: !!sess && valid && !!effectivePseudo, retry: false }
  );

  useEffect(() => {
    const err = metrics.error ?? dd.error;
    if (err?.data?.code === "UNAUTHORIZED") {
      clearSession();
      navigate("/login", { replace: true });
    }
    if (err?.data?.code === "FORBIDDEN") navigate("/", { replace: true });
  }, [metrics.error, dd.error, navigate]);

  if (!sess) return null;

  const m = metrics.data?.metrics;
  const loading = metrics.isLoading || dd.isLoading;
  const err = metrics.error ?? dd.error;

  return (
    <PageShell
      active="agent"
      title={m ? m.displayName : decodeURIComponent(pseudo)}
      subtitle={dd.data ? `${dd.data.from} → ${dd.data.to} · individual performance` : undefined}
      syncIssue={!!err}
      onRefresh={() => { metrics.refetch(); dd.refetch(); }}
      period={{ preset, from, to, onChange: (p, f, t) => setPeriod(p, f, t) }}
    >
      {loading ? (
        <SkeletonRows n={10} />
      ) : err ? (
        <div className="panel mx-auto mt-16 max-w-md p-6 text-center">
          <div className="text-sm text-red-500">{err.message}</div>
          <button
            onClick={() => { metrics.refetch(); dd.refetch(); }}
            className="mt-4 rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-600 hover:border-primary/40 hover:text-primary"
          >
            Retry
          </button>
        </div>
      ) : m && dd.data ? (
        <div className="space-y-4">
          <KpiStrip t={m} />
          <TargetCards targets={m.targets} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <TrendChart data={m.trend} />
            </div>
            <ConvSpeedPanel data={dd.data.convSpeed} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <FollowUpPanel m={m} />
            </div>
            <SourcePanel sources={m.leadsBySource} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <HourlyHeatmap data={dd.data.hourly} />
            <CategoryMix data={dd.data.categorySplit} />
            <LostAnalysis data={dd.data.lostBreakdown} />
          </div>

          <LeadTable rows={dd.data.leadRows} title="Lead Detail — this agent" />
        </div>
      ) : null}
    </PageShell>
  );
}
