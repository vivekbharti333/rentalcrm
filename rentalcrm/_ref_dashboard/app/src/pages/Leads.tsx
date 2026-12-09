import { useEffect, useMemo } from "react";
import { useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { clearSession } from "@/lib/session";
import PageShell, { useRequireSession } from "@/components/dash/PageShell";
import { usePeriod } from "@/components/dash/PeriodPicker";
import { SkeletonRows } from "@/components/dash/ui";
import LostAnalysis from "@/components/dash/LostAnalysis";
import ConvSpeedPanel from "@/components/dash/ConvSpeedPanel";
import HourlyHeatmap from "@/components/dash/HourlyHeatmap";
import { CategoryMix, WeekdayPattern } from "@/components/dash/CategoryMix";
import LeadTable from "@/components/dash/LeadTable";

export default function Leads() {
  const sess = useRequireSession();
  const navigate = useNavigate();
  const { preset, from, to, setPeriod, valid } = usePeriod();

  const input = useMemo(
    () => ({
      sessionToken: sess?.token ?? "",
      preset,
      from: preset === "custom" ? from : undefined,
      to: preset === "custom" ? to : undefined,
    }),
    [sess?.token, preset, from, to]
  );

  const dd = trpc.crm.deepDive.useQuery(input, { enabled: !!sess && valid, retry: false });

  useEffect(() => {
    if (dd.error?.data?.code === "UNAUTHORIZED") {
      clearSession();
      navigate("/login", { replace: true });
    }
  }, [dd.error, navigate]);

  if (!sess) return null;

  const owners = [...new Set((dd.data?.leadRows ?? []).map((r) => r.owner))].sort();

  return (
    <PageShell
      active="leads"
      title="Lead Explorer"
      subtitle={dd.data ? `${dd.data.from} → ${dd.data.to} · every lead at row level` : undefined}
      syncIssue={!!dd.error}
      onRefresh={() => dd.refetch()}
      period={{ preset, from, to, onChange: (p, f, t) => setPeriod(p, f, t) }}
    >
      {dd.isLoading ? (
        <SkeletonRows n={10} />
      ) : dd.error ? (
        <div className="panel mx-auto mt-16 max-w-md p-6 text-center">
          <div className="text-sm text-red-500">{dd.error.message}</div>
          <button
            onClick={() => dd.refetch()}
            className="mt-4 rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-600 hover:border-primary/40 hover:text-primary"
          >
            Retry
          </button>
        </div>
      ) : dd.data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <LostAnalysis data={dd.data.lostBreakdown} />
            <ConvSpeedPanel data={dd.data.convSpeed} />
            <WeekdayPattern data={dd.data.weekday} />
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <HourlyHeatmap data={dd.data.hourly} />
            </div>
            <CategoryMix data={dd.data.categorySplit} />
          </div>
          <LeadTable rows={dd.data.leadRows} showOwner={dd.data.scope === "team"} owners={owners} />
        </div>
      ) : null}
    </PageShell>
  );
}
