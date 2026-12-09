import type { BucketStat } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";

const CLASS_COLOR: Record<string, string> = {
  "Auto-closed — requirement date crossed": "bg-slate-400",
  "Same-day decline": "bg-red-400",
  "Died after missed follow-up": "bg-amber-400",
  "Died during follow-up": "bg-orange-400",
};

export default function LostAnalysis({ data }: { data: BucketStat[] }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <Panel
      title="Lost Lead Analysis"
      right={<span className="text-[10px] text-slate-400">{total} disposed in period</span>}
    >
      {data.length === 0 ? (
        <Empty text="No disposals in this period" />
      ) : (
        <div className="space-y-3">
          {data.map((d) => (
            <div key={d.bucket}>
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-slate-600">{d.bucket}</span>
                <span className="num text-slate-500">
                  {d.count} · <span className="text-red-500">{total ? Math.round((d.count / total) * 100) : 0}%</span>
                  {d.value > 0 && <span className="ml-1.5 text-slate-400">{inr(d.value)}</span>}
                </span>
              </div>
              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${CLASS_COLOR[d.bucket] ?? "bg-slate-400"}`}
                  style={{ width: `${(d.count / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
          <p className="pt-1 text-[10px] leading-relaxed text-slate-400">
            Classes are derived from lead dates (the CRM has no explicit lost-reason field yet).
          </p>
        </div>
      )}
    </Panel>
  );
}
