import { useEffect, useMemo, useRef, useState } from "react";
import type { TeamMetrics } from "@contracts/types";
import { Panel, Empty } from "./ui";
import { cn } from "@/lib/utils";

const ICON: Record<string, string> = {
  critical: "●",
  warning: "▲",
  info: "○",
};
const TONE: Record<string, string> = {
  critical: "text-red-500",
  warning: "text-amber-600",
  info: "text-cyan-600",
};

type Alert = TeamMetrics["alerts"][number];

const PAGE_SIZE = 3; // three rows visible at a time
const AUTO_MS = 5000; // auto-slide cadence
const SWIPE_MIN_PX = 40; // horizontal distance that counts as a manual slide

// Display priority (management's chosen fold order): the first fold belongs
// to today's actionable trio — "no conversion yet" nudges, hot leads
// (pickup reminders first, then the queue), and pending closures. The
// "untouched > 24h" escalations and the rest follow — stable within groups.
const KIND_RANK: Record<string, number> = { "no-conv": 0, "hot-soon": 1, "hot-today": 2, "pending-closure": 3, untouched: 4 };
const displayRank = (a: Alert): number =>
  (a.kind && KIND_RANK[a.kind]) ??
  (/no conversion yet/i.test(a.text)
    ? 0
    : /pickup within 1 hour/i.test(a.text)
      ? 1
      : /hot lead/i.test(a.text)
        ? 2
        : /pending closure/i.test(a.text)
          ? 3
          : /untouched/i.test(a.text)
            ? 4
            : 5);

export default function AlertsPanel({ alerts }: { alerts: Alert[] }) {
  const ordered = useMemo(
    () =>
      alerts
        .map((a, i) => ({ a, i }))
        .sort((x, y) => displayRank(x.a) - displayRank(y.a) || x.i - y.i)
        .map((x) => x.a),
    [alerts]
  );
  const pages = useMemo(() => {
    const out: Alert[][] = [];
    for (let i = 0; i < ordered.length; i += PAGE_SIZE) out.push(ordered.slice(i, i + PAGE_SIZE));
    return out;
  }, [ordered]);

  const [page, setPage] = useState(0);
  const [paused, setPaused] = useState(false);
  const cur = pages.length ? page % pages.length : 0;
  const touchX = useRef<number | null>(null);

  const go = (d: number) => setPage((p) => (p + d + pages.length) % pages.length);

  // Auto-slide left → right through the pages; pauses while hovered.
  useEffect(() => {
    if (pages.length <= 1 || paused) return;
    const t = setInterval(() => setPage((p) => (p + 1) % pages.length), AUTO_MS);
    return () => clearInterval(t);
  }, [pages.length, paused]);

  const critical = alerts.filter((a) => a.severity === "critical").length;

  return (
    <Panel
      title="Attention Required"
      pad={false}
      right={
        <span className="flex items-center gap-2">
          <span
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold",
              critical > 0 ? "bg-red-100 text-red-600" : "bg-amber-100 text-amber-700"
            )}
          >
            {alerts.length} open
            {/* the critical split drops off on narrow screens so the badge never wraps */}
            {critical > 0 && <span className="hidden sm:inline"> · {critical} critical</span>}
          </span>
          {pages.length > 1 && (
            <span className="flex items-center gap-1">
              <button
                aria-label="Previous"
                onClick={() => go(-1)}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-800"
              >
                ‹
              </button>
              <button
                aria-label="Next"
                onClick={() => go(1)}
                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-800"
              >
                ›
              </button>
            </span>
          )}
        </span>
      }
    >
      {alerts.length === 0 ? (
        <Empty text="All clear — nothing needs attention" />
      ) : (
        <div className="p-4 pt-3">
          {/* hover pauses on desktop; horizontal swipe slides manually on touch */}
          <div
            className="overflow-hidden"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onTouchStart={(e) => {
              touchX.current = e.touches[0].clientX;
              setPaused(true);
            }}
            onTouchEnd={(e) => {
              const x0 = touchX.current;
              touchX.current = null;
              setPaused(false);
              if (x0 == null) return;
              const dx = e.changedTouches[0].clientX - x0;
              if (Math.abs(dx) >= SWIPE_MIN_PX) go(dx < 0 ? 1 : -1);
            }}
          >
            <div
              className="flex transition-transform duration-500 ease-in-out"
              style={{ transform: `translateX(-${cur * 100}%)` }}
            >
              {pages.map((group, gi) => (
                <ul key={gi} className="w-full shrink-0 space-y-2 pr-px">
                  {group.map((a, i) => {
                    // Hot leads (today's queue + imminent pickups) get a
                    // distinct, high-contrast treatment — flame/clock + warm
                    // gradient + accent bar — so they can't be mistaken for a
                    // routine severity card.
                    const hot =
                      a.kind === "hot-today" || a.kind === "hot-soon" || (!a.kind && /hot lead|pickup within 1 hour/i.test(a.text));
                    return (
                      <li
                        key={i}
                        className={cn(
                          "flex gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed",
                          hot
                            ? "border-orange-300 bg-gradient-to-r from-orange-100 via-amber-50 to-red-50 font-medium text-orange-900 shadow-[inset_3px_0_0_0_theme(colors.orange.400)]"
                            : a.severity === "critical"
                              ? "border-red-200 bg-red-50 text-red-700"
                              : a.severity === "warning"
                                ? "border-amber-200 bg-amber-50 text-amber-700"
                                : "border-cyan-200 bg-cyan-50 text-slate-700"
                        )}
                      >
                        {hot ? (
                          <span className="shrink-0 text-[13px] leading-none" aria-label={a.kind === "hot-soon" ? "Pickup reminder" : "Hot lead"}>
                            {a.kind === "hot-soon" ? "⏰" : "🔥"}
                          </span>
                        ) : (
                          <span className={cn("mt-px shrink-0 text-[9px]", TONE[a.severity])}>{ICON[a.severity]}</span>
                        )}
                        <span>{a.text}</span>
                      </li>
                    );
                  })}
                </ul>
              ))}
            </div>
          </div>
          {pages.length > 1 && (
            // generous clearance from the last card so the dots never touch it
            <div className="mt-4 flex justify-center gap-1 pb-0.5 pt-1">
              {pages.map((_, i) => (
                <button
                  key={i}
                  aria-label={`Go to page ${i + 1}`}
                  onClick={() => setPage(i)}
                  className={cn(
                    "h-1.5 rounded-full transition-all",
                    i === cur ? "w-4 bg-slate-400" : "w-1.5 bg-slate-200 hover:bg-slate-300"
                  )}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
