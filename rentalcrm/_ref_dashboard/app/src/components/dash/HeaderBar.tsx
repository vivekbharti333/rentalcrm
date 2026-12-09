import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { clearSession, istDate, istTime } from "@/lib/session";
import type { PeriodPreset, SessionUser } from "@contracts/types";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

function useClock() {
  const [now, setNow] = useState(istTime());
  useEffect(() => {
    const t = setInterval(() => setNow(istTime()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export interface HeaderPeriod {
  preset: PeriodPreset;
  from: string;
  to: string;
  onChange: (p: PeriodPreset, from?: string, to?: string) => void;
}

const PERIOD_ITEMS: { key: PeriodPreset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This Week" },
  { key: "biweekly", label: "Biweekly" },
  { key: "month", label: "This Month" },
];

export default function HeaderBar({
  user,
  token,
  active,
  syncIssue = false,
  period,
  onRefresh,
  onSettings,
  onLeaderboard,
}: {
  user: SessionUser;
  token: string;
  active: "dashboard" | "leads" | "agent";
  syncIssue?: boolean;
  period?: HeaderPeriod;
  onRefresh?: () => void;
  onSettings?: () => void;
  onLeaderboard?: () => void;
}) {
  const navigate = useNavigate();
  const logout = trpc.crm.logout.useMutation();
  const clock = useClock();
  const [customOpen, setCustomOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const nav = [
    { key: "dashboard", label: "Dashboard", to: "/" },
    { key: "leads", label: "Lead Explorer", to: "/leads" },
  ] as const;

  const activePeriodLabel =
    period?.preset === "custom"
      ? `Custom${period.from && period.to ? ` (${period.from} → ${period.to})` : ""}`
      : PERIOD_ITEMS.find((p) => p.key === period?.preset)?.label;

  return (
    <>
      <header className="sticky top-0 z-40 -mx-4 mb-5 border-b border-slate-200 bg-white/85 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="flex items-center gap-x-2">
          {/* live status dot — green = live, amber = sync glitch */}
          <Link
            to="/"
            title={syncIssue ? "Sync issue — open menu to refresh" : "Live from romeyourway CRM"}
            className="flex items-center px-1 py-2"
          >
            <span className={cn("live-dot", syncIssue && "issue")} />
          </Link>

          <nav className="flex items-center gap-1">
            {nav.map((n) => (
              <Link
                key={n.key}
                to={n.to}
                className={cn(
                  "whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors sm:px-3",
                  active === n.key ? "bg-primary/10 text-primary" : "text-slate-500 hover:text-slate-800"
                )}
              >
                {n.label}
              </Link>
            ))}
            {onLeaderboard && (
              <button
                onClick={onLeaderboard}
                className="whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:text-slate-800 sm:px-3"
              >
                Leaderboard
              </button>
            )}
          </nav>

          {/* right-side menu */}
          <div className="ml-auto">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                  title="Menu"
                >
                  <span className="max-w-[110px] truncate font-medium">{user.name}</span>
                  <span className="text-slate-400">☰</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-slate-800">{user.name}</span>
                  <span className="micro-label text-primary">{user.roleType}</span>
                  <span className="num mt-1 text-[10px] font-normal text-slate-400">
                    {istDate()} · {clock} IST
                  </span>
                </DropdownMenuLabel>

                {period && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="micro-label py-1 text-slate-400">
                      Period — {activePeriodLabel}
                    </DropdownMenuLabel>
                    {PERIOD_ITEMS.map((p) => (
                      <DropdownMenuItem
                        key={p.key}
                        className="cursor-pointer justify-between"
                        onClick={() => period.onChange(p.key)}
                      >
                        {p.label}
                        {period.preset === p.key && <span className="text-primary">✓</span>}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuItem
                      className="cursor-pointer justify-between"
                      onClick={() => {
                        setCustomFrom(period.from);
                        setCustomTo(period.to);
                        setCustomOpen(true);
                      }}
                    >
                      Custom range…
                      {period.preset === "custom" && <span className="text-primary">✓</span>}
                    </DropdownMenuItem>
                  </>
                )}

                <DropdownMenuSeparator />
                {onRefresh && (
                  <DropdownMenuItem onClick={onRefresh} className="cursor-pointer">
                    ⟳ Refresh from CRM
                  </DropdownMenuItem>
                )}
                {onSettings && (
                  <DropdownMenuItem onClick={onSettings} className="cursor-pointer">
                    ⚙ Targets & calendar settings
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="cursor-pointer text-red-600 focus:text-red-600"
                  onClick={() => {
                    logout.mutate({ sessionToken: token });
                    clearSession();
                    navigate("/login", { replace: true });
                  }}
                >
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* custom range dialog */}
      {period && (
        <Dialog open={customOpen} onOpenChange={setCustomOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Custom period</DialogTitle>
            </DialogHeader>
            <div className="flex items-center gap-2 pt-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="num w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-primary/50"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="num w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-primary/50"
              />
            </div>
            <button
              disabled={!customFrom || !customTo}
              onClick={() => {
                period.onChange("custom", customFrom, customTo);
                setCustomOpen(false);
              }}
              className="mt-4 w-full rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-40"
            >
              Apply
            </button>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
