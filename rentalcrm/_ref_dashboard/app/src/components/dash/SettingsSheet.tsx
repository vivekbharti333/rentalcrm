import { useEffect, useState } from "react";
import { trpc } from "@/providers/trpc";
import { inr } from "@/lib/session";
import { Panel, SkeletonRows } from "./ui";
import { cn } from "@/lib/utils";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default function SettingsSheet({
  sessionToken,
  onClose,
  onSaved,
}: {
  sessionToken: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const utils = trpc.useUtils();
  const cfg = trpc.crm.getTargetConfig.useQuery({ sessionToken });
  const agentList = trpc.crm.agents.useQuery({ sessionToken });
  const [weekOff, setWeekOff] = useState(0);
  const [defs, setDefs] = useState({ daily: 12000, weekly: 72000, biweekly: 144000, monthly: 288000 });
  const [onDuty, setOnDuty] = useState(6);
  const [team, setTeam] = useState<{ daily: number; weekly: number; biweekly: number; monthly: number } | null>(null);
  const [month, setMonth] = useState("default");
  const [agent, setAgent] = useState("*");
  const [vals, setVals] = useState({ daily: 12000, weekly: 72000, biweekly: 144000, monthly: 288000 });
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cfg.data) {
      setWeekOff(cfg.data.config.weekOffDay);
      setDefs(cfg.data.config.defaultTargets);
      setTeam(cfg.data.config.teamTargets ?? null);
    }
  }, [cfg.data]);

  // Suggested team targets. Week-offs are spread across days, so only the DAILY
  // number shrinks with on-duty strength — over a week every executive still
  // works their 6 days and owes their full weekly/biweekly/monthly target.
  const agentCount = (agentList.data ?? []).length || 8;
  const suggested = {
    daily: onDuty * defs.daily,
    weekly: agentCount * defs.weekly,
    biweekly: agentCount * defs.biweekly,
    monthly: agentCount * defs.monthly,
  };

  const saveCfg = trpc.crm.saveConfig.useMutation({
    onSuccess: () => {
      setMsg("Defaults saved");
      onSaved();
    },
    onError: (e) => setMsg(e.message),
  });
  const saveTarget = trpc.crm.saveTarget.useMutation({
    onSuccess: () => {
      setMsg("Target row saved");
      utils.crm.getTargetConfig.invalidate();
      onSaved();
    },
    onError: (e) => setMsg(e.message),
  });
  const delTarget = trpc.crm.deleteTarget.useMutation({
    onSuccess: () => {
      utils.crm.getTargetConfig.invalidate();
      onSaved();
    },
  });

  const num = (s: string) => Math.max(0, Math.round(Number(s.replace(/[^\d]/g, "")) || 0));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="h-full w-full max-w-md overflow-y-auto border-l border-slate-200 bg-white p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide text-slate-800">Settings — Targets & Calendar</h2>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            ✕
          </button>
        </div>

        {cfg.isLoading ? (
          <SkeletonRows n={6} />
        ) : (
          <div className="space-y-5">
            <Panel title="Global defaults">
              <label className="micro-label text-slate-500">Weekly off day</label>
              <select
                value={weekOff}
                onChange={(e) => setWeekOff(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-primary/50"
              >
                {DAYS.map((d, i) => (
                  <option key={d} value={i} className="bg-white">
                    {d}
                  </option>
                ))}
              </select>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["daily", "weekly", "biweekly", "monthly"] as const).map((k) => (
                  <div key={k}>
                    <label className="micro-label text-slate-500">{k}</label>
                    <input
                      defaultValue={defs[k]}
                      onBlur={(e) => setDefs((p) => ({ ...p, [k]: num(e.target.value) }))}
                      className="num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-primary/50"
                    />
                  </div>
                ))}
              </div>
              <button
                onClick={() => saveCfg.mutate({ sessionToken, weekOffDay: weekOff, defaultTargets: defs, teamTargets: team })}
                disabled={saveCfg.isPending}
                className="mt-3 w-full rounded-lg bg-primary py-2 text-sm font-semibold text-white transition hover:brightness-95 disabled:opacity-50"
              >
                {saveCfg.isPending ? "Saving…" : "Save defaults"}
              </button>
            </Panel>

            <Panel title="Team targets (after week-offs)">
              <p className="text-[11px] leading-relaxed text-slate-500">
                With 2–3 executives off each day, only the <b>daily</b> team target drops — over a full
                week every executive still works their 6 days, so weekly/biweekly/monthly stay at
                team size × individual target.
              </p>
              <div className="mt-3 flex items-center gap-3">
                <label className="micro-label shrink-0 text-slate-500">Executives on duty / day</label>
                <input
                  type="number"
                  min={1}
                  max={agentCount}
                  value={onDuty}
                  onChange={(e) => setOnDuty(Math.max(1, Math.min(agentCount, Number(e.target.value) || 1)))}
                  className="num w-20 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-primary/50"
                />
                <button
                  onClick={() => setTeam({ ...suggested })}
                  className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary/20"
                >
                  Use suggested
                </button>
              </div>
              <div className="num mt-1.5 text-[10px] text-slate-400">
                suggested: {inr(suggested.daily)} / {inr(suggested.weekly)} / {inr(suggested.biweekly)} / {inr(suggested.monthly)}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["daily", "weekly", "biweekly", "monthly"] as const).map((k) => (
                  <div key={k}>
                    <label className="micro-label text-slate-500">team {k}</label>
                    <input
                      value={team ? team[k] : ""}
                      placeholder={String(suggested[k])}
                      onChange={(e) =>
                        setTeam((p) => ({ ...(p ?? { ...suggested }), [k]: num(e.target.value) }))
                      }
                      className="num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-primary/50"
                    />
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => saveCfg.mutate({ sessionToken, weekOffDay: weekOff, defaultTargets: defs, teamTargets: team ?? suggested })}
                  disabled={saveCfg.isPending}
                  className="flex-1 rounded-lg bg-primary py-2 text-sm font-semibold text-white transition hover:brightness-95 disabled:opacity-50"
                >
                  {saveCfg.isPending ? "Saving…" : "Save team targets"}
                </button>
                {team != null && (
                  <button
                    onClick={() => {
                      setTeam(null);
                      saveCfg.mutate({ sessionToken, weekOffDay: weekOff, defaultTargets: defs, teamTargets: null });
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-500 transition hover:bg-slate-50"
                    title="Back to auto: team size × individual targets"
                  >
                    Reset to auto
                  </button>
                )}
              </div>
              <div className="mt-1.5 text-[10px] text-slate-400">
                {team == null
                  ? "Auto mode: team target = sum of the 8 executives' targets (assumes all on duty daily)."
                  : "Override active — team cards use these numbers."}
              </div>
            </Panel>

            <Panel title="Per-agent / per-month override">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="micro-label text-slate-500">Agent</label>
                  <select
                    value={agent}
                    onChange={(e) => setAgent(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-800 outline-none focus:border-primary/50"
                  >
                    <option value="*" className="bg-white">All agents (default)</option>
                    {(agentList.data ?? []).filter((a) => !a.isWebBucket).map((a) => (
                      <option key={a.pseudoName} value={a.pseudoName} className="bg-white">
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="micro-label text-slate-500">Month</label>
                  <input
                    type="month"
                    value={month === "default" ? "" : month}
                    onChange={(e) => setMonth(e.target.value || "default")}
                    className="num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-[7px] text-xs text-slate-800 outline-none focus:border-primary/50"
                  />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["daily", "weekly", "biweekly", "monthly"] as const).map((k) => (
                  <div key={k}>
                    <label className="micro-label text-slate-500">{k}</label>
                    <input
                      value={vals[k]}
                      onChange={(e) => setVals((p) => ({ ...p, [k]: num(e.target.value) }))}
                      className="num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-primary/50"
                    />
                  </div>
                ))}
              </div>
              <button
                onClick={() =>
                  saveTarget.mutate({ sessionToken, agentPseudo: agent, month, ...vals })
                }
                disabled={saveTarget.isPending}
                className="mt-3 w-full rounded-lg border border-primary/40 bg-primary/10 py-2 text-sm font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-50"
              >
                {saveTarget.isPending ? "Saving…" : "Save override"}
              </button>
            </Panel>

            <Panel title={`Saved overrides (${cfg.data?.rows.length ?? 0})`} pad={false}>
              <div className="max-h-56 overflow-y-auto">
                {(cfg.data?.rows ?? []).length === 0 && (
                  <div className="p-4 text-xs text-slate-400">No overrides — global defaults apply everywhere.</div>
                )}
                {(cfg.data?.rows ?? []).map((r) => (
                  <div
                    key={`${r.agentPseudo}|${r.month}`}
                    className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-700">
                        {r.agentPseudo === "*" ? "All agents" : r.agentPseudo}
                        <span className="ml-2 text-slate-400">{r.month}</span>
                      </div>
                      <div className="num mt-0.5 text-[10px] text-slate-500">
                        {inr(r.daily)} / {inr(r.weekly)} / {inr(r.biweekly)} / {inr(r.monthly)}
                      </div>
                    </div>
                    <button
                      onClick={() => delTarget.mutate({ sessionToken, agentPseudo: r.agentPseudo, month: r.month })}
                      className={cn("rounded px-2 py-1 text-[10px] text-red-500 hover:bg-red-50")}
                    >
                      delete
                    </button>
                  </div>
                ))}
              </div>
            </Panel>

            {msg && <div className="text-center text-xs text-slate-600">{msg}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
