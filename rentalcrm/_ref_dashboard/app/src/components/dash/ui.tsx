import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({
  title,
  right,
  children,
  className,
  pad = true,
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <section className={cn("panel", className)}>
      {title != null && (
        <div className="panel-header">
          <span className="whitespace-nowrap">{title}</span>
          {right}
        </div>
      )}
      <div className={cn(pad && "p-4")}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = "text-slate-900",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: string;
}) {
  return (
    <div className="panel px-4 py-3.5">
      <div className="micro-label text-slate-500">{label}</div>
      <div className={cn("num mt-1.5 text-[26px] font-semibold leading-none tracking-tight", tone)}>
        {value}
      </div>
      {sub != null && <div className="mt-1.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Bar({
  pct,
  className,
  barClassName,
}: {
  pct: number;
  className?: string;
  barClassName?: string;
}) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-slate-100", className)}>
      <div
        className={cn("h-full rounded-full bg-primary transition-all", barClassName)}
        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
      />
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="px-2 py-6 text-center text-xs text-slate-400">{text}</div>;
}

export function SkeletonRows({ n = 5 }: { n?: number }) {
  return (
    <div className="space-y-2.5 p-1">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="skeleton-line" style={{ width: `${88 - i * 7}%` }} />
      ))}
    </div>
  );
}

export function Pill({
  active,
  children,
  onClick,
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-[11px] font-medium tracking-wide transition-colors",
        active
          ? "border-primary/60 bg-primary/15 text-primary"
          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-800"
      )}
    >
      {children}
    </button>
  );
}
