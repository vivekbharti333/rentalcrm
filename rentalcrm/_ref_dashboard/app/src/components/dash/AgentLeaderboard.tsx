import { useState } from "react";
import type { AgentMetrics } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";
import { cn } from "@/lib/utils";

type SortKey = "salesAmount" | "wonCount" | "leadsReceived" | "cohortConvPct" | "sameDayConvPct" | "followupPool";

const COLS: { key: SortKey; label: string }[] = [
  { key: "salesAmount", label: "Sales" },
  { key: "wonCount", label: "Won" },
  { key: "leadsReceived", label: "Leads" },
  { key: "cohortConvPct", label: "Conv %" },
];

export default function AgentLeaderboard({
  agents,
  selected,
  onSelect,
  viewerPseudo = null,
  canOpen,
}: {
  agents: AgentMetrics[];
  selected: string | null;
  onSelect: (pseudo: string | null) => void;
  /** The signed-in user's own pseudo — their row gets a YOU badge. */
  viewerPseudo?: string | null;
  /**
   * Which rows may open a detail page. Omit → every row opens (management).
   * Agents pass (p) => p === viewerPseudo so the board is visible to all but
   * detail pages stay private to the logged-in ID.
   */
  canOpen?: (pseudo: string) => boolean;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("salesAmount");
  const rows = [...agents].sort((a, b) => (b[sortKey] as number) - (a[sortKey] as number));
  const maxSales = Math.max(1, ...agents.map((a) => a.salesAmount));
  const openable = (p: string) => (canOpen ? canOpen(p) : true);
  const restricted = !!canOpen;

  return (
    <Panel
      title="Agent Leaderboard"
      pad={false}
      right={
        <span className="flex gap-1">
          {COLS.map((c) => (
            <button
              key={c.key}
              onClick={() => setSortKey(c.key)}
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px]",
                sortKey === c.key ? "bg-primary/15 text-primary" : "text-slate-500 hover:text-slate-700"
              )}
            >
              {c.label}
            </button>
          ))}
        </span>
      }
    >
      {rows.length === 0 ? (
        <Empty text="No agent activity in this period" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-2 font-medium">Agent</th>
                <th className="px-2 py-2 text-right font-medium">Leads</th>
                <th className="px-2 py-2 text-right font-medium">Won</th>
                <th className="px-2 py-2 text-right font-medium">Conv%</th>
                <th className="px-2 py-2 text-right font-medium">Same-day</th>
                <th className="px-2 py-2 text-right font-medium">FU pool</th>
                <th className="px-2 py-2 text-right font-medium">Sales</th>
                <th className="w-[18%] px-4 py-2 font-medium">vs best</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const active = selected === a.pseudoName;
                const allowed = openable(a.pseudoName);
                const mine = viewerPseudo != null && viewerPseudo === a.pseudoName;
                return (
                  <tr
                    key={a.pseudoName}
                    onClick={() => allowed && onSelect(active ? null : a.pseudoName)}
                    title={allowed ? undefined : "View only — you can open your own page"}
                    className={cn(
                      "border-b border-slate-100 transition-colors",
                      allowed && "cursor-pointer",
                      active ? "bg-primary/[0.08]" : allowed ? "hover:bg-slate-50" : "",
                      mine && !active && "bg-primary/[0.04]",
                      a.isWebBucket && "opacity-60"
                    )}
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-800">
                        {a.displayName}
                        {mine && (
                          <span className="ml-1.5 rounded bg-primary/15 px-1 py-px align-middle text-[9px] font-bold tracking-wide text-primary">
                            YOU
                          </span>
                        )}
                      </div>
                      {a.isWebBucket && <div className="text-[10px] text-slate-400">web bucket</div>}
                    </td>
                    <td className="num px-2 py-2.5 text-right text-cyan-700">{a.leadsReceived}</td>
                    <td className="num px-2 py-2.5 text-right text-emerald-700">{a.wonCount}</td>
                    <td className="num px-2 py-2.5 text-right text-slate-700">{a.cohortConvPct}%</td>
                    <td className="num px-2 py-2.5 text-right text-slate-600">
                      {a.sameDayWon}/{a.sameDayLeads}
                    </td>
                    <td className={cn("num px-2 py-2.5 text-right", a.overdueFollowups > 0 ? "text-red-600" : "text-slate-600")}>
                      {a.followupPool}
                      {a.overdueFollowups > 0 && <span className="ml-1 text-[10px]">({a.overdueFollowups}!)</span>}
                    </td>
                    <td className="num px-2 py-2.5 text-right font-semibold text-slate-900">{inr(a.salesAmount)}</td>
                    <td className="px-4 py-2.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-primary/80"
                          style={{ width: `${(a.salesAmount / maxSales) * 100}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {restricted && (
            <div className="border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400">
              Board is visible to the whole team — tap your own row to open your detail page; other rows are view-only.
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
