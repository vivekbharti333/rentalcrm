import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TrendPoint } from "@contracts/types";
import { inr } from "@/lib/session";
import { Panel, Empty } from "./ui";

export default function TrendChart({ data }: { data: TrendPoint[] }) {
  const rows = data.map((d) => ({
    ...d,
    day: d.date.slice(8) + "/" + d.date.slice(5, 7),
  }));
  return (
    <Panel
      title="Daily Trend"
      right={
        <span className="flex items-center gap-3 text-[10px] text-slate-500">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-cyan-500" /> leads
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-0.5 w-3 rounded bg-emerald-500" /> sales ₹
          </span>
        </span>
      }
    >
      {rows.length === 0 ? (
        <Empty text="No activity in this period" />
      ) : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="rgba(15,23,42,0.07)" vertical={false} />
              <XAxis
                dataKey="day"
                tick={{ fill: "#64748b", fontSize: 10 }}
                tickLine={false}
                axisLine={{ stroke: "rgba(15,23,42,0.14)" }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                yAxisId="l"
                tick={{ fill: "#64748b", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={28}
                allowDecimals={false}
              />
              <YAxis
                yAxisId="r"
                orientation="right"
                tick={{ fill: "#64748b", fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={52}
                tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
              />
              <Tooltip
                cursor={{ fill: "rgba(15,23,42,0.05)" }}
                contentStyle={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 10,
                  fontSize: 12,
                }}
                labelStyle={{ color: "#64748b" }}
                formatter={(value: number, name: string) =>
                  name === "sales" ? [inr(value), "Sales"] : [value, name === "leads" ? "Leads" : "Won"]
                }
              />
              <Bar yAxisId="l" dataKey="leads" fill="#06b6d4" fillOpacity={0.8} radius={[3, 3, 0, 0]} maxBarSize={26} />
              <Line
                yAxisId="r"
                type="monotone"
                dataKey="sales"
                stroke="#059669"
                strokeWidth={2}
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  );
}
