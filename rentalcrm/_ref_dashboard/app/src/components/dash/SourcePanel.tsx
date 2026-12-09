import type { SourceSplit } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";

export default function SourcePanel({ sources }: { sources: SourceSplit[] }) {
  const total = sources.reduce((s, x) => s + x.leads, 0);
  return (
    <Panel title="Lead Source Split" right={<span className="text-[10px] text-slate-400">Call · WhatsApp · Web · Email</span>}>
      {sources.length === 0 ? (
        <Empty text="No leads in this period" />
      ) : (
        <div className="space-y-3">
          {sources.map((s) => (
            <div key={s.source}>
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-slate-700">{s.source}</span>
                <span className="num text-slate-600">
                  {s.leads} leads · {s.won} won · <span className="text-emerald-700">{s.convPct}%</span>
                </span>
              </div>
              <div className="mt-1 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-cyan-500" style={{ width: `${total ? (s.leads / total) * 100 : 0}%` }} />
              </div>
              <div className="num mt-0.5 text-[10px] text-slate-400">{inr(s.revenue)} revenue</div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
