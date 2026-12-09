import type { FunnelStage } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";

const STAGE_COLORS: Record<string, string> = {
  Received: "bg-slate-400",
  Enquiry: "bg-cyan-500",
  Hot: "bg-orange-500",
  "In Follow-up": "bg-amber-500",
  "Pending Payment": "bg-violet-500",
  Won: "bg-emerald-500",
  Lost: "bg-red-400",
};

export default function FunnelChart({ funnel }: { funnel: FunnelStage[] }) {
  const max = Math.max(1, ...funnel.map((f) => f.count));
  return (
    <Panel title="Lead Funnel — cohort outcome">
      {funnel.length === 0 ? (
        <Empty text="No leads in this period" />
      ) : (
        <div className="space-y-2.5">
          {funnel.map((f) => (
            <div key={f.stage}>
              <div className="mb-1 flex items-baseline justify-between text-[11px]">
                <span className="text-slate-600">{f.stage}</span>
                <span className="num text-slate-700">
                  {f.count}
                  {f.value > 0 && <span className="ml-1.5 text-slate-500">{inr(f.value)}</span>}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${STAGE_COLORS[f.stage] ?? "bg-slate-500"}`}
                  style={{ width: `${(f.count / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
