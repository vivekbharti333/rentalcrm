import type { HourStat } from "@contracts/types";
import { Panel, Empty } from "./ui";

export default function HourlyHeatmap({ data }: { data: HourStat[] }) {
  const max = Math.max(1, ...data.map((h) => h.leads));
  const total = data.reduce((s, h) => s + h.leads, 0);
  // find peak window
  const peak = data.reduce((best, h) => (h.leads > best.leads ? h : best), data[0]);
  return (
    <Panel
      title="Lead Intake by Hour"
      right={
        total > 0 ? (
          <span className="text-[10px] text-slate-400">
            peak {String(peak.hour).padStart(2, "0")}:00 · {peak.leads} leads
          </span>
        ) : undefined
      }
    >
      {total === 0 ? (
        <Empty text="No leads in this period" />
      ) : (
        <>
          <div className="flex items-end gap-[3px]" style={{ height: 88 }}>
            {data.map((h) => (
              <div key={h.hour} className="group relative flex-1">
                <div
                  className="w-full rounded-sm bg-cyan-500/80 transition-all group-hover:bg-cyan-600"
                  style={{ height: `${(h.leads / max) * 78 + (h.leads ? 6 : 2)}px`, opacity: h.leads ? 0.45 + 0.55 * (h.leads / max) : 0.12 }}
                />
                <div className="pointer-events-none absolute -top-8 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-600 shadow-sm group-hover:block">
                  {String(h.hour).padStart(2, "0")}:00 — {h.leads} leads{h.won ? `, ${h.won} won` : ""}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[9px] text-slate-400">
            {[0, 6, 12, 18, 23].map((h) => (
              <span key={h}>{String(h).padStart(2, "0")}:00</span>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}
