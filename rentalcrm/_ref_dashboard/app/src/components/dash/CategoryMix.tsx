import type { CategoryStat, WeekdayStat } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";

export function CategoryMix({ data }: { data: CategoryStat[] }) {
  const max = Math.max(1, ...data.map((c) => c.leads));
  return (
    <Panel title="Category Performance">
      {data.length === 0 ? (
        <Empty text="No leads in this period" />
      ) : (
        <div className="space-y-2.5">
          {data.map((c) => (
            <div key={c.category}>
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-slate-700">{c.category}</span>
                <span className="num text-slate-500">
                  {c.leads} leads · {c.won} won ·{" "}
                  <span className={c.convPct >= 40 ? "text-emerald-600" : "text-slate-500"}>{c.convPct}%</span>
                </span>
              </div>
              <div className="mt-1 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-cyan-500/70" style={{ width: `${(c.leads / max) * 100}%` }} />
              </div>
              <div className="num mt-0.5 text-[10px] text-slate-400">{inr(c.revenue)} revenue</div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

const WD_COLORS = { leads: "bg-cyan-500/70", sales: "bg-emerald-500/80" };

export function WeekdayPattern({ data }: { data: WeekdayStat[] }) {
  const maxLeads = Math.max(1, ...data.map((d) => d.leads));
  const maxSales = Math.max(1, ...data.map((d) => d.sales));
  return (
    <Panel
      title="Weekday Pattern"
      right={
        <span className="flex items-center gap-3 text-[10px] text-slate-400">
          <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-cyan-500/70" /> leads in</span>
          <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-emerald-500/80" /> sales ₹</span>
        </span>
      }
    >
      {data.every((d) => d.leads === 0 && d.sales === 0) ? (
        <Empty text="No activity in this period" />
      ) : (
        <div className="space-y-2">
          {data.map((d) => (
            <div key={d.day} className="flex items-center gap-2">
              <span className="micro-label w-8 shrink-0 text-slate-500">{d.day}</span>
              <div className="flex-1 space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${WD_COLORS.leads}`} style={{ width: `${(d.leads / maxLeads) * 100}%` }} />
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${WD_COLORS.sales}`} style={{ width: `${(d.sales / maxSales) * 100}%` }} />
                </div>
              </div>
              <span className="num w-20 shrink-0 text-right text-[10px] text-slate-500">
                {d.leads} · {inr(d.sales)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
