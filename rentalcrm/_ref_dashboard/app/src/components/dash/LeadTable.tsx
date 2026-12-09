import { useMemo, useState } from "react";
import type { LeadRow } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";
import { cn } from "@/lib/utils";

const STATUS_FILTERS = ["All", "Open", "Won", "Lost", "In Follow-up", "Pending Payment"] as const;

const STATUS_BADGE: Record<string, string> = {
  WON: "bg-emerald-50 text-emerald-600 border-emerald-200",
  LOST: "bg-red-50 text-red-500 border-red-200",
  HOT: "bg-orange-50 text-orange-600 border-orange-200",
  ENQUIRY: "bg-cyan-50 text-cyan-600 border-cyan-200",
  INFO: "bg-slate-100 text-slate-500 border-slate-200",
  ASSIGNED: "bg-violet-50 text-violet-600 border-violet-200",
};

function matchesFilter(l: LeadRow, f: (typeof STATUS_FILTERS)[number]): boolean {
  switch (f) {
    case "All": return true;
    case "Open": return l.status !== "WON" && l.status !== "LOST";
    case "Won": return l.status === "WON";
    case "Lost": return l.status === "LOST";
    case "In Follow-up": return l.fuStage != null;
    case "Pending Payment": return l.secondStatus === "PENDING_PAYMENT" && l.status !== "WON" && l.status !== "LOST";
  }
}

export default function LeadTable({
  rows,
  showOwner = false,
  owners = [],
  title = "Lead Detail",
}: {
  rows: LeadRow[];
  showOwner?: boolean;
  owners?: string[];
  title?: string;
}) {
  const [status, setStatus] = useState<(typeof STATUS_FILTERS)[number]>("All");
  const [source, setSource] = useState("All");
  const [owner, setOwner] = useState("All");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(25);

  const sources = useMemo(() => ["All", ...new Set(rows.map((r) => r.source))], [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        matchesFilter(r, status) &&
        (source === "All" || r.source === source) &&
        (owner === "All" || r.owner === owner) &&
        (!needle ||
          r.customer.toLowerCase().includes(needle) ||
          r.mobile.includes(needle) ||
          r.bookingId.includes(needle))
    );
  }, [rows, status, source, owner, q]);

  const visible = filtered.slice(0, limit);

  return (
    <Panel
      title={title}
      pad={false}
      right={<span className="text-[10px] text-slate-400">{filtered.length} of {rows.length} leads</span>}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => { setStatus(f); setLimit(25); }}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors",
              status === f
                ? "border-primary/50 bg-primary/10 text-primary"
                : "border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300"
            )}
          >
            {f}
          </button>
        ))}
        <select
          value={source}
          onChange={(e) => { setSource(e.target.value); setLimit(25); }}
          className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-600 outline-none"
        >
          {sources.map((s) => <option key={s} value={s}>{s === "All" ? "All sources" : s}</option>)}
        </select>
        {showOwner && (
          <select
            value={owner}
            onChange={(e) => { setOwner(e.target.value); setLimit(25); }}
            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-600 outline-none"
          >
            <option value="All">All agents</option>
            {owners.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )}
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setLimit(25); }}
          placeholder="Search name / mobile / booking id"
          className="ml-auto w-48 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[10px] text-slate-700 outline-none focus:border-primary/40"
        />
      </div>

      {filtered.length === 0 ? (
        <Empty text="No leads match these filters" />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-2 font-medium">Received</th>
                  <th className="px-2 py-2 font-medium">Customer</th>
                  <th className="px-2 py-2 font-medium">Requirement</th>
                  <th className="px-2 py-2 font-medium">Category</th>
                  <th className="px-2 py-2 font-medium">Source</th>
                  {showOwner && <th className="px-2 py-2 font-medium">Agent</th>}
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="px-2 py-2 text-right font-medium">Days</th>
                  <th className="px-2 py-2 text-right font-medium">Amount</th>
                  <th className="px-4 py-2 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-b border-slate-50 transition-colors hover:bg-slate-50/60">
                    <td className="num px-4 py-2 text-slate-600">
                      {r.created.slice(5).split("-").reverse().join("/")}
                      <span className="ml-1 text-[10px] text-slate-400">{String(r.createdHour).padStart(2, "0")}:00</span>
                    </td>
                    <td className="px-2 py-2">
                      <div className="max-w-[130px] truncate font-medium text-slate-700">{r.customer}</div>
                      <div className="num text-[10px] text-slate-400">{r.mobile}</div>
                    </td>
                    <td className="num px-2 py-2 text-slate-600">
                      {r.requirement ? r.requirement.slice(5).split("-").reverse().join("/") : "—"}
                    </td>
                    <td className="max-w-[140px] truncate px-2 py-2 text-slate-600" title={r.category}>{r.category}</td>
                    <td className="px-2 py-2 text-slate-600">{r.source}</td>
                    {showOwner && <td className="px-2 py-2 text-slate-600">{r.owner}</td>}
                    <td className="px-2 py-2">
                      <span className={cn("inline-block rounded-full border px-2 py-0.5 text-[9px] font-semibold tracking-wide", STATUS_BADGE[r.status] ?? "bg-slate-100 text-slate-500 border-slate-200")}>
                        {r.status}
                      </span>
                    </td>
                    <td className="num px-2 py-2 text-right text-slate-600">{r.daysToClose ?? "—"}</td>
                    <td className="num px-2 py-2 text-right font-medium text-slate-800">{r.amount ? inr(r.amount) : "—"}</td>
                    <td className="max-w-[200px] truncate px-4 py-2 text-[10px] text-slate-500" title={r.disposalClass ?? r.fuStage ?? ""}>
                      {r.status === "LOST" ? (
                        <span className="text-red-400">{r.disposalClass}</span>
                      ) : r.fuStage ? (
                        <span className="text-amber-500">{r.fuStage}{r.nextFollowup ? ` · next ${r.nextFollowup.slice(5)}` : ""}</span>
                      ) : r.secondStatus === "PENDING_PAYMENT" ? (
                        <span className="text-violet-500">Payment pending</span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > limit && (
            <button
              onClick={() => setLimit((l) => l + 50)}
              className="w-full border-t border-slate-100 py-2 text-center text-[11px] font-medium text-primary hover:bg-primary/5"
            >
              Show more ({filtered.length - limit} remaining)
            </button>
          )}
        </>
      )}
    </Panel>
  );
}
