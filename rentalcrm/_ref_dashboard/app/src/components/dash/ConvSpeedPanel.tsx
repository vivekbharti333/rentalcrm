import type { BucketStat } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";

const COLORS = ["bg-emerald-400", "bg-cyan-400", "bg-amber-400", "bg-red-400"];

export default function ConvSpeedPanel({ data }: { data: BucketStat[] }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <Panel
      title="Conversion Speed"
      right={<span className="text-[10px] text-slate-400">days from lead → booking</span>}
    >
      {total === 0 ? (
        <Empty text="No conversions in this period" />
      ) : (
        <div className="space-y-3">
          {/* stacked bar */}
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
            {data.map((d, i) =>
              d.count > 0 ? (
                <div
                  key={d.bucket}
                  className={`h-full ${COLORS[i]}`}
                  style={{ width: `${(d.count / total) * 100}%` }}
                  title={`${d.bucket}: ${d.count}`}
                />
              ) : null
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {data.map((d, i) => (
              <div key={d.bucket} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2">
                <span className="flex items-center gap-1.5 text-[11px] text-slate-600">
                  <span className={`inline-block h-2 w-2 rounded-sm ${COLORS[i]}`} />
                  {d.bucket}
                </span>
                <span className="num text-xs font-semibold text-slate-800">
                  {d.count}
                  <span className="ml-1 font-normal text-slate-400">
                    ({total ? Math.round((d.count / total) * 100) : 0}%)
                  </span>
                </span>
              </div>
            ))}
          </div>
          <div className="num text-[10px] text-slate-400">
            {inr(data.reduce((s, d) => s + d.value, 0))} booked · same-day closes are the healthiest sign of lead quality
          </div>
        </div>
      )}
    </Panel>
  );
}
