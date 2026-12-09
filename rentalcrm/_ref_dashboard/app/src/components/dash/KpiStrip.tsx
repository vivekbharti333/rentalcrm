import { inr, pct } from "@/lib/session";
import { Stat } from "./ui";

export interface KpiTotals {
  leadsReceived: number;
  wonCount: number;
  salesAmount: number;
  salesBookingAmount: number;
  cohortConvPct: number;
  sameDayLeads: number;
  sameDayWon: number;
  sameDayConvPct: number;
  followupPool: number;
  followupWon: number;
  overdueFollowups: number;
  lostCount: number;
  lostRatePct: number;
  pendingPaymentCount: number;
  pendingPaymentValue: number;
  untouchedLeads: number;
  avgBookingValue: number;
  revenuePerLead: number;
}

export default function KpiStrip({ t }: { t: KpiTotals }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <Stat label="Leads Received" value={t.leadsReceived} sub={`${inr(t.revenuePerLead)} rev / lead`} tone="text-cyan-600" />
      <Stat
        label="Conversions"
        value={t.wonCount}
        sub={`${pct(t.cohortConvPct)} cohort conv · avg ${inr(t.avgBookingValue)}`}
        tone="text-emerald-600"
      />
      <Stat
        label="Sales Collected"
        value={inr(t.salesAmount)}
        sub={`Booking amt ${inr(t.salesBookingAmount)} · min(actual, booking)`}
        tone="text-emerald-600"
      />
      <Stat
        label="Same-Day Requirement"
        value={`${t.sameDayWon}/${t.sameDayLeads}`}
        sub={`${pct(t.sameDayConvPct)} converted`}
        tone="text-amber-600"
      />
      <Stat
        label="Follow-up Pool"
        value={t.followupPool}
        sub={`${t.followupWon} won from FU · ${t.overdueFollowups} overdue`}
        tone={t.overdueFollowups > 0 ? "text-red-600" : "text-amber-600"}
      />
      <Stat
        label="Lost / Disposed"
        value={t.lostCount}
        sub={`${pct(t.lostRatePct)} loss rate · ${t.untouchedLeads} untouched`}
        tone="text-red-600"
      />
    </div>
  );
}
