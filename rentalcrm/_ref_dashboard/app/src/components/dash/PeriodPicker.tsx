import { useState } from "react";
import { useSearchParams } from "react-router";
import type { PeriodPreset } from "@contracts/types";

export function usePeriod() {
  const [params, setParams] = useSearchParams();
  const preset = (params.get("preset") as PeriodPreset) || "month";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const [, force] = useState(0);

  const setPeriod = (p: PeriodPreset, f?: string, t?: string) => {
    const next = new URLSearchParams(params);
    next.set("preset", p);
    if (f) next.set("from", f); else next.delete("from");
    if (t) next.set("to", t); else next.delete("to");
    setParams(next, { replace: true });
  };

  const valid = preset !== "custom" || (!!from && !!to);
  return { preset, from, to, setPeriod, valid, refresh: () => force((n) => n + 1) };
}
