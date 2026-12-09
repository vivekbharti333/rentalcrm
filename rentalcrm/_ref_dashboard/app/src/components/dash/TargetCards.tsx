import type { TargetProgress } from "@contracts/types";
import { inr } from "@/lib/session";
import { Bar, Panel } from "./ui";
import { cn } from "@/lib/utils";

function toneFor(p: TargetProgress): { bar: string; text: string } {
  if (p.achievementPct >= 100) return { bar: "bg-emerald-500", text: "text-emerald-600" };
  if (p.pacePct != null && p.achievementPct + 5 < p.pacePct)
    return { bar: "bg-red-400", text: "text-red-600" };
  return { bar: "bg-amber-400", text: "text-amber-600" };
}

function Card({ p }: { p: TargetProgress }) {
  const tone = toneFor(p);
  return (
    <div className="panel p-4">
      <div className="flex items-baseline justify-between">
        <span className="micro-label text-slate-500">{p.label}</span>
        <span className="text-[10px] text-slate-400">{p.periodLabel}</span>
      </div>
      <div className="num mt-2 text-[22px] font-semibold leading-none">
        <span className={tone.text}>{inr(p.actual)}</span>
        <span className="ml-1 text-sm font-normal text-slate-500">/ {inr(p.target)}</span>
      </div>
      <Bar pct={p.achievementPct} className="mt-3" barClassName={tone.bar} />
      <div className="mt-2 flex items-baseline justify-between text-[11px]">
        <span className={cn("num font-medium", tone.text)}>{p.achievementPct}% achieved</span>
        {p.pacePct != null && <span className="num text-slate-500">pace {p.pacePct}%</span>}
      </div>
      <div className="mt-1.5 text-[11px] text-slate-500">
        {p.gap >= 0 ? (
          <span className="text-emerald-600">ahead by {inr(p.gap)}</span>
        ) : p.requiredDaily != null ? (
          <>
            need <span className="num text-slate-700">{inr(p.requiredDaily)}</span>/day · gap{" "}
            <span className="num">{inr(-p.gap)}</span>
          </>
        ) : (
          <>gap {inr(-p.gap)}</>
        )}
        {p.projected != null && p.pacePct != null && p.pacePct < 100 && (
          <span className="ml-1 text-slate-400">· proj {inr(p.projected)}</span>
        )}
      </div>
    </div>
  );
}

export default function TargetCards({ targets }: { targets: TargetProgress[] }) {
  return (
    <Panel title="Sales vs Target" pad={false}>
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
        {targets.map((p) => (
          <Card key={p.label} p={p} />
        ))}
      </div>
    </Panel>
  );
}
