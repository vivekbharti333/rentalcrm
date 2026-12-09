import type { AgentMetrics } from "@contracts/types";
import { Panel } from "./ui";

export default function FollowUpPanel({ m }: { m: Pick<AgentMetrics, "followupPool" | "followupUniqueLeads" | "followupPoolByStage" | "followupWon" | "directWon" | "overdueFollowups" | "pendingPaymentCount" | "pendingPaymentValue" | "importantCount" | "untouchedLeads" | "missingPickupDate" | "autoClosedCount" | "manualClosedCount"> }) {
  const stageMax = Math.max(1, ...m.followupPoolByStage.map((s) => s.count));
  return (
    <Panel title="Follow-up Health">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="micro-label text-slate-500">Open pool (CRM tabs)</div>
          <div className="num mt-1 text-2xl font-semibold text-amber-600">{m.followupPool}</div>
          <div className="text-[10px] text-slate-400">{m.followupUniqueLeads} unique leads</div>
          <div className="mt-2 space-y-1.5">
            {m.followupPoolByStage.length === 0 && (
              <div className="text-[11px] text-slate-400">No open follow-ups</div>
            )}
            {m.followupPoolByStage.map((s) => (
              <div key={s.stage} className="flex items-center gap-2 text-[11px]">
                <span className="w-24 shrink-0 text-slate-500">{s.stage}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-amber-500"
                    style={{ width: `${(s.count / stageMax) * 100}%` }}
                  />
                </div>
                <span className="num w-5 text-right text-slate-600">{s.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-2 text-[11px]">
          <Row k="Won after follow-up" v={m.followupWon} tone="text-emerald-600" />
          <Row k="Won direct (day-0)" v={m.directWon} tone="text-cyan-600" />
          <Row k="Overdue follow-ups" v={m.overdueFollowups} tone={m.overdueFollowups ? "text-red-600" : "text-slate-700"} />
          <Row k="Untouched > 24h" v={m.untouchedLeads} tone={m.untouchedLeads ? "text-red-600" : "text-slate-700"} />
          <Row k="No requirement date" v={m.missingPickupDate} tone={m.missingPickupDate ? "text-amber-600" : "text-slate-700"} />
          <Row k="Pending payment" v={m.pendingPaymentCount} tone="text-violet-600" />
          <Row k="Auto-closed (date crossed)" v={m.autoClosedCount} tone="text-slate-600" />
          <Row k="Manually disposed" v={m.manualClosedCount} tone="text-slate-600" />
        </div>
      </div>
    </Panel>
  );
}

function Row({ k, v, tone }: { k: string; v: number; tone: string }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <span className="text-slate-500">{k}</span>
      <span className={`num text-sm font-semibold ${tone}`}>{v}</span>
    </div>
  );
}
