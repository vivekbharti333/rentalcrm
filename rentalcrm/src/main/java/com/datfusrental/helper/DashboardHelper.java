package com.datfusrental.helper;

import java.text.SimpleDateFormat;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import javax.persistence.TypedQuery;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.datfusrental.constant.Constant;
import com.datfusrental.dao.LeadDetailsDao;
import com.datfusrental.enums.RoleType;
import com.datfusrental.enums.Status;
import com.datfusrental.exceptions.BizException;
import com.datfusrental.object.request.DashboardRequestObject;
import com.datfusrental.object.response.BucketStat;
import com.datfusrental.object.response.DashboardAlert;
import com.datfusrental.object.response.FollowupStageCount;
import com.datfusrental.object.response.FunnelStage;
import com.datfusrental.object.response.TrendPoint;

@Component
public class DashboardHelper {

	@Autowired
	private LeadDetailsDao leadDetailsDao;

	public void validateDashboardRequest(DashboardRequestObject dashboardRequest) throws BizException {
		if (dashboardRequest == null) {
			throw new BizException(Constant.BAD_REQUEST_CODE, "Bad Request Object Null");
		}
		if (dashboardRequest.getRoleType() == null || dashboardRequest.getRoleType().trim().isEmpty()) {
			throw new BizException(Constant.BAD_REQUEST_CODE, "Role Type is required");
		}
		if (!"TODAY".equalsIgnoreCase(dashboardRequest.getRequestedFor())) {
			throw new BizException(Constant.BAD_REQUEST_CODE, "requestFor must be TODAY");
		}
		String ownerId = isSuperadmin(dashboardRequest) ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();
		if (ownerId == null || ownerId.trim().isEmpty()) {
			throw new BizException(Constant.BAD_REQUEST_CODE,
					isSuperadmin(dashboardRequest) ? "Superadmin Id is required" : "Created By is required");
		}
	}

	public boolean isSuperadmin(DashboardRequestObject dashboardRequest) {
		return RoleType.SUPERADMIN.name().equalsIgnoreCase(dashboardRequest.getRoleType());
	}

	public void populateTodayCounts(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		Object[] counts = leadDetailsDao.getEntityManager()
				.createQuery("SELECT SUM(CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END), SUM(LD.actualAmount) "
						+ "FROM LeadDetails LD WHERE LD.status = :status AND " + ownerFilter
						+ " AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate", Object[].class)
				.setParameter("status", Status.WON.name())
				.setParameter("ownerId", team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy())
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.getSingleResult();
		dashboardRequest.setTodayTotalWinCount(counts[0] == null ? 0L : ((Number) counts[0]).longValue());
		dashboardRequest.setTodayTotalWonAmount(counts[1] == null ? 0L : ((Number) counts[1]).longValue());
		populateKpiCounts(dashboardRequest, team, startDate, endDate);
	}
	
	// Default week-off day used for target pace math. Make this configurable
	// (e.g., read from app_config) if different tenants use different week-offs.
	private static final DayOfWeek DEFAULT_WEEK_OFF = DayOfWeek.SUNDAY;

	public List<DashboardRequestObject> saleVsTarget(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);

		LocalDate dayStart = today;
		LocalDate dayEnd = today.plusDays(1);
		LocalDate weekStart = today.with(DayOfWeek.MONDAY);
		LocalDate weekEnd = weekStart.plusDays(7);
		LocalDate monthStart = today.withDayOfMonth(1);
		LocalDate monthEnd = today.withDayOfMonth(today.lengthOfMonth());

		// Biweekly = calendar half-months (1-15 and 16-end), matching the
		// reference dashboard's resolvePeriod("biweekly").
		LocalDate biweeklyStart;
		LocalDate biweeklyEnd;
		if (today.getDayOfMonth() <= 15) {
			biweeklyStart = monthStart;
			biweeklyEnd = monthStart.withDayOfMonth(15);
		} else {
			biweeklyStart = monthStart.withDayOfMonth(16);
			biweeklyEnd = monthEnd;
		}

		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");

		// Sales collected (min of actual/booking per won lead) for each period,
		// one query, conditional sums with proper period boundaries.
		Object[] actuals = leadDetailsDao.getEntityManager()
				.createQuery("SELECT "
						+ "SUM(CASE WHEN LD.changeStatusDate >= :dayStart AND LD.changeStatusDate < :dayEnd THEN CASE WHEN LD.upgradeRootId IS NOT NULL THEN COALESCE(LD.upgradeReceivedMargin, 0) WHEN LD.actualAmount > 0 AND LD.bookingAmount > 0 THEN CASE WHEN LD.actualAmount < LD.bookingAmount THEN LD.actualAmount ELSE LD.bookingAmount END WHEN LD.actualAmount > 0 THEN LD.actualAmount ELSE COALESCE(LD.bookingAmount, 0) END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.changeStatusDate >= :weekStart AND LD.changeStatusDate < :weekEnd THEN CASE WHEN LD.upgradeRootId IS NOT NULL THEN COALESCE(LD.upgradeReceivedMargin, 0) WHEN LD.actualAmount > 0 AND LD.bookingAmount > 0 THEN CASE WHEN LD.actualAmount < LD.bookingAmount THEN LD.actualAmount ELSE LD.bookingAmount END WHEN LD.actualAmount > 0 THEN LD.actualAmount ELSE COALESCE(LD.bookingAmount, 0) END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.changeStatusDate >= :biweeklyStart AND LD.changeStatusDate < :biweeklyEnd THEN CASE WHEN LD.upgradeRootId IS NOT NULL THEN COALESCE(LD.upgradeReceivedMargin, 0) WHEN LD.actualAmount > 0 AND LD.bookingAmount > 0 THEN CASE WHEN LD.actualAmount < LD.bookingAmount THEN LD.actualAmount ELSE LD.bookingAmount END WHEN LD.actualAmount > 0 THEN LD.actualAmount ELSE COALESCE(LD.bookingAmount, 0) END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.changeStatusDate >= :monthStart AND LD.changeStatusDate < :monthEnd THEN CASE WHEN LD.upgradeRootId IS NOT NULL THEN COALESCE(LD.upgradeReceivedMargin, 0) WHEN LD.actualAmount > 0 AND LD.bookingAmount > 0 THEN CASE WHEN LD.actualAmount < LD.bookingAmount THEN LD.actualAmount ELSE LD.bookingAmount END WHEN LD.actualAmount > 0 THEN LD.actualAmount ELSE COALESCE(LD.bookingAmount, 0) END ELSE 0 END) "
						+ "FROM LeadDetails LD WHERE LD.status IN :wonStatuses AND " + ownerFilter + " "
						+ "AND LD.changeStatusDate >= :monthStart AND LD.changeStatusDate < :dayEnd", Object[].class)
				.setParameter("ownerId", team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy())
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("dayStart", atStartOfDay(dayStart, zone))
				.setParameter("dayEnd", atStartOfDay(dayEnd, zone))
				.setParameter("weekStart", atStartOfDay(weekStart, zone))
				.setParameter("weekEnd", atStartOfDay(weekEnd, zone))
				.setParameter("biweeklyStart", atStartOfDay(biweeklyStart, zone))
				.setParameter("biweeklyEnd", atStartOfDay(biweeklyEnd.plusDays(1), zone))
				.setParameter("monthStart", atStartOfDay(monthStart, zone))
				.setParameter("monthEnd", atStartOfDay(monthEnd.plusDays(1), zone))
				.getSingleResult();

		List<DashboardRequestObject> targets = new ArrayList<>();
		targets.add(buildTargetCard("Today", dayStart.toString(), nz(actuals[0]), nz(dashboardRequest.getDailyTarget()),
				dayStart, dayStart, today));
		targets.add(buildTargetCard("This Week", weekStart + " → " + weekEnd.minusDays(1), nz(actuals[1]),
				nz(dashboardRequest.getWeeklyTarget()), weekStart, weekEnd.minusDays(1), today));
		targets.add(buildTargetCard("Bi-weekly", biweeklyStart + " → " + biweeklyEnd, nz(actuals[2]),
				nz(dashboardRequest.getBiweeklyTarget()), biweeklyStart, biweeklyEnd, today));
		targets.add(buildTargetCard("This Month", monthStart.toString(), nz(actuals[3]),
				nz(dashboardRequest.getMonthlyTarget()), monthStart, monthEnd, today));
		return targets;
	}

	private DashboardRequestObject buildTargetCard(String label, String periodLabel, long actual, long target,
			LocalDate periodFrom, LocalDate periodTo, LocalDate today) {
		DashboardRequestObject card = new DashboardRequestObject();
		boolean isCurrent = !today.isBefore(periodFrom) && !today.isAfter(periodTo);
		long[] wd = workingDays(periodFrom, periodTo, today);
		long totalWorkingDays = wd[0];
		long elapsedWorkingDays = wd[1];
		long remainingWorkingDays = wd[2];

		long gap = actual - target;
		long requiredDaily = 0L;
		if (isCurrent && gap < 0) {
			requiredDaily = remainingWorkingDays > 0 ? (long) Math.ceil(-gap / (double) remainingWorkingDays) : 0L;
		}
		long projected = isCurrent && elapsedWorkingDays > 0
				? Math.round((actual / (double) elapsedWorkingDays) * totalWorkingDays)
				: actual;

		card.setTargetLabel(label);
		card.setTargetPeriodLabel(periodLabel);
		card.setTargetActualAmount(actual);
		card.setTargetAmount(target);
		card.setTargetAchievementPct(pct(actual, target));
		card.setTargetPacePct(isCurrent && totalWorkingDays > 0
				? round1(elapsedWorkingDays * 100.0 / totalWorkingDays)
				: null);
		card.setTargetGap(gap);
		card.setTargetRequiredDaily(requiredDaily);
		card.setTargetProjected(projected);
		return card;
	}

	private Date atStartOfDay(LocalDate date, ZoneId zone) {
		return Date.from(date.atStartOfDay(zone).toInstant());
	}

	// Working days between periodFrom and periodTo (inclusive), excluding the
	// default week-off day. Returns [total, elapsed, remaining].
	private long[] workingDays(LocalDate periodFrom, LocalDate periodTo, LocalDate today) {
		long total = 0, elapsed = 0;
		for (LocalDate d = periodFrom; !d.isAfter(periodTo); d = d.plusDays(1)) {
			if (d.getDayOfWeek() == DEFAULT_WEEK_OFF) {
				continue;
			}
			total++;
			if (!d.isAfter(today)) {
				elapsed++;
			}
		}
		return new long[] { total, elapsed, Math.max(0, total - elapsed) };
	}

	private double round1(double value) {
		return Math.round(value * 10.0) / 10.0;
	}

	// KPI strip values for the dashboard cards (Leads Received, Conversions,
	// Sales Collected, Same-Day Requirement, Follow-up Pool, Lost / Disposed).
	private void populateKpiCounts(DashboardRequestObject dashboardRequest, boolean team, Date startDate, Date endDate) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		Date now = new Date();
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");
		List<String> closedStatuses = List.of(Status.WON.name(), "ASSIGNED", "LOST");

		Object[] kpi = leadDetailsDao.getEntityManager()
				.createQuery("SELECT "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate "
						+ "     THEN CASE WHEN LD.upgradeRootId IS NOT NULL THEN COALESCE(LD.upgradeReceivedMargin, 0) WHEN LD.actualAmount > 0 AND LD.bookingAmount > 0 THEN CASE WHEN LD.actualAmount < LD.bookingAmount THEN LD.actualAmount ELSE LD.bookingAmount END WHEN LD.actualAmount > 0 THEN LD.actualAmount ELSE COALESCE(LD.bookingAmount, 0) END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate THEN LD.bookingAmount ELSE 0 END), "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate "
						+ "     AND LD.pickupDateTime >= :startDate AND LD.pickupDateTime < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate "
						+ "     AND LD.pickupDateTime >= :startDate AND LD.pickupDateTime < :endDate AND LD.status IN :wonStatuses THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate "
						+ "     AND LD.nextFollowupDate IS NOT NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL AND LD.nextFollowupDate < :now THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status = 'LOST' AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END) "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND ((LD.createdAt >= :startDate AND LD.createdAt < :endDate) "
						+ "     OR (LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate) "
						+ "     OR (LD.status = 'LOST' AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate) "
						+ "     OR (LD.status NOT IN :closedStatuses))", Object[].class)
				.setParameter("ownerId", team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy())
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("closedStatuses", closedStatuses)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.setParameter("now", now)
				.getSingleResult();

		long leadsReceivedToday = nz(kpi[0]);
		long wonCountToday = nz(kpi[1]);
		long salesAmountToday = nz(kpi[2]);
		long salesBookingAmountToday = nz(kpi[3]);
		long sameDayLeadsToday = nz(kpi[4]);
		long sameDayWonToday = nz(kpi[5]);
		long followupWonToday = nz(kpi[6]);
		long followupPool = nz(kpi[7]);
		long overdueFollowups = nz(kpi[8]);
		long lostCountToday = nz(kpi[9]);
		long untouchedLeads = nz(kpi[10]);

		dashboardRequest.setLeadsReceivedToday(leadsReceivedToday);
		dashboardRequest.setWonCountToday(wonCountToday);
		dashboardRequest.setSalesAmountToday(salesAmountToday);
		dashboardRequest.setSalesBookingAmountToday(salesBookingAmountToday);
		dashboardRequest.setSameDayLeadsToday(sameDayLeadsToday);
		dashboardRequest.setSameDayWonToday(sameDayWonToday);
		dashboardRequest.setFollowupWonToday(followupWonToday);
		dashboardRequest.setFollowupPool(followupPool);
		dashboardRequest.setOverdueFollowups(overdueFollowups);
		dashboardRequest.setLostCountToday(lostCountToday);
		dashboardRequest.setUntouchedLeads(untouchedLeads);
		dashboardRequest.setCohortConvPct(pct(wonCountToday, leadsReceivedToday));
		dashboardRequest.setSameDayConvPct(pct(sameDayWonToday, sameDayLeadsToday));
		dashboardRequest.setLostRatePct(pct(lostCountToday, lostCountToday + wonCountToday));
		dashboardRequest.setRevenuePerLead(round2(leadsReceivedToday == 0L ? 0D
				: salesAmountToday * 1.0 / leadsReceivedToday));
		dashboardRequest.setAvgBookingValue(round2(wonCountToday == 0L ? 0D
				: salesBookingAmountToday * 1.0 / wonCountToday));
	}

	private long nz(Object value) {
		return value == null ? 0L : ((Number) value).longValue();
	}

	private double pct(long part, long whole) {
		return whole == 0L ? 0D : Math.round(part * 10000.0 / whole) / 100.0;
	}

	private double round2(double value) {
		return Math.round(value * 100.0) / 100.0;
	}

	public List<DashboardRequestObject> getTodayWonSummaryByCreatedBy(DashboardRequestObject dashboardRequest)
			throws BizException {

		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		Date now = new Date();
		// Role-driven visibility for the Agent Leaderboard: the board ranks the
		// sales floor only, so every logged-in role — SUPERADMIN, ADMIN,
		// TEAM_LEADER or a sales executive — sees just the sale executives
		// (matching the reference dashboard's agent registry). The client-sent
		// allData flag is ignored.
		List<String> visibleRoleTypes = List.of("SALE_EXECUTIVE", "SALE EXECUTIVE", "SALES_EXECUTIVE",
				"SALES EXECUTIVE");
		List<String> webBuckets = List.of("Romeyourway Web", "Nauti Amigo Web", "Rome Your Way", "Nauti Amigo");
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");
		List<String> closedStatuses = List.of(Status.WON.name(), "ASSIGNED", "LOST");

		// Single grouped query returning every Agent Leaderboard metric per agent.
		// Owner key follows the reference dashboard: a lead belongs to its
		// pseudoName when present, otherwise to the creator (createdBy/loginId).
		// This matches the CRM "owner" semantics used by the alerts endpoint.
		TypedQuery<Object[]> summaryQuery = leadDetailsDao.getEntityManager()
				.createQuery("SELECT COALESCE(LD.pseudoName, LD.createdBy), U.loginId, U.firstName, U.lastName, U.roleType, U.pseudoName, "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate "
						+ "     THEN CASE WHEN LD.upgradeRootId IS NOT NULL THEN COALESCE(LD.upgradeReceivedMargin, 0) WHEN LD.actualAmount > 0 AND LD.bookingAmount > 0 THEN CASE WHEN LD.actualAmount < LD.bookingAmount THEN LD.actualAmount ELSE LD.bookingAmount END WHEN LD.actualAmount > 0 THEN LD.actualAmount ELSE COALESCE(LD.bookingAmount, 0) END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate "
						+ "     AND LD.pickupDateTime >= :startDate AND LD.pickupDateTime < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate "
						+ "     AND LD.pickupDateTime >= :startDate AND LD.pickupDateTime < :endDate AND LD.status IN :wonStatuses THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL AND LD.nextFollowupDate < :now THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END) "
						+ "FROM LeadDetails LD "
						+ "LEFT JOIN User U ON (LD.pseudoName IS NOT NULL AND LD.pseudoName = U.pseudoName) OR (LD.pseudoName IS NULL AND LD.createdBy = U.loginId) "
						+ "WHERE U.roleType IN :roleTypes AND (U.pseudoName IS NULL OR U.pseudoName NOT IN :webBuckets) "
						+ "AND ((LD.createdAt >= :startDate AND LD.createdAt < :endDate) "
						+ "     OR (LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate) "
						+ "     OR (LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL)) "
						+ "GROUP BY COALESCE(LD.pseudoName, LD.createdBy), U.loginId, U.firstName, U.lastName, U.roleType, U.pseudoName "
						+ "ORDER BY SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END) DESC, U.firstName ASC, U.lastName ASC",
						Object[].class)
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("closedStatuses", closedStatuses)
				.setParameter("roleTypes", visibleRoleTypes)
				.setParameter("webBuckets", webBuckets)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.setParameter("now", now);
		List<Object[]> groupedResults = summaryQuery.getResultList();

		List<DashboardRequestObject> summary = new ArrayList<>();
		for (Object[] row : groupedResults) {
			DashboardRequestObject item = new DashboardRequestObject();
			String ownerKey = (String) row[0];
			String loginId = row[1] == null ? ownerKey : row[1].toString().trim();
			String firstName = row[2] == null ? "" : row[2].toString().trim();
			String lastName = row[3] == null ? "" : row[3].toString().trim();
			long wonCount = ((Number) row[6]).longValue();
			long leadsReceived = ((Number) row[8]).longValue();
			// createdBy stays the user's loginId so the Angular component can keep
			// using it for row identity / the "YOU" badge. pseudoName now carries
			// the owner key (pseudoName fallback createdBy) for future use.
			item.setCreatedBy(loginId);
			item.setCreatedByName((firstName + " " + lastName).trim().isEmpty() ? ownerKey
					: (firstName + " " + lastName).trim());
			item.setRoleType((String) row[4]);
			item.setPseudoName(ownerKey);
			// Existing fields kept for clients already using them.
			item.setWonLeadCount(wonCount);
			item.setTotalActualAmount(row[7] == null ? 0L : ((Number) row[7]).longValue());
			item.setActualAmountCount(wonCount);
			// Agent Leaderboard fields.
			item.setWonCount(wonCount);
			item.setSalesAmount(item.getTotalActualAmount());
			item.setLeadsReceived(leadsReceived);
			item.setCohortConvPct(leadsReceived == 0L ? 0D
					: Math.round((wonCount * 10000.0 / leadsReceived)) / 100.0);
			item.setSameDayLeads(((Number) row[9]).longValue());
			item.setSameDayWon(((Number) row[10]).longValue());
			item.setFollowupPool(((Number) row[11]).longValue());
			item.setOverdueFollowups(((Number) row[12]).longValue());
			summary.add(item);
		}

		return summary;
	}

	// Follow-up Health card: open follow-up pool breakdown plus outcome counters.
	// followupPool / overdueFollowups / untouchedLeads use the exact same
	// definitions as the KPI strip (populateKpiCounts). followupUniqueLeads
	// equals followupPool because this schema stores one row per lead.
	// autoClosedCount = open leads whose requirement (pickup) date has already
	// crossed (the pool a date-crossed auto-close would sweep).
	// manualClosedCount = leads disposed as LOST today.
	public DashboardRequestObject followupHealth(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		Date now = new Date();
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		String ownerId = team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");
		List<String> closedStatuses = List.of(Status.WON.name(), "ASSIGNED", "LOST");

		Object[] health = leadDetailsDao.getEntityManager()
				.createQuery("SELECT "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate AND LD.nextFollowupDate IS NOT NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate AND LD.nextFollowupDate IS NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL AND LD.nextFollowupDate < :now THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.pickupDateTime IS NULL THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.secondStatus = 'PENDING_PAYMENT' THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.pickupDateTime IS NOT NULL AND LD.pickupDateTime < :now THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status = 'LOST' AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END) "
						+ "FROM LeadDetails LD WHERE " + ownerFilter, Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("closedStatuses", closedStatuses)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.setParameter("now", now)
				.getSingleResult();

		// Open follow-up pool broken down by CRM tab (lead status).
		List<Object[]> stageRows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT LD.status, COUNT(LD.id) FROM LeadDetails LD WHERE " + ownerFilter
						+ " AND LD.status NOT IN :closedStatuses AND LD.nextFollowupDate IS NOT NULL AND LD.upgradeRootId IS NULL "
						+ "GROUP BY LD.status", Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("closedStatuses", closedStatuses)
				.getResultList();

		List<FollowupStageCount> poolByStage = new ArrayList<>();
		for (Object[] stageRow : stageRows) {
			poolByStage.add(new FollowupStageCount(stageRow[0] == null ? "UNKNOWN" : stageRow[0].toString(),
					((Number) stageRow[1]).longValue()));
		}
		poolByStage.sort((a, b) -> Long.compare(b.getCount(), a.getCount()));

		DashboardRequestObject result = new DashboardRequestObject();
		result.setFollowupPool(nz(health[0]));
		result.setFollowupUniqueLeads(nz(health[0]));
		result.setFollowupWon(nz(health[1]));
		result.setDirectWon(nz(health[2]));
		result.setOverdueFollowups(nz(health[3]));
		result.setUntouchedLeads(nz(health[4]));
		result.setMissingPickupDate(nz(health[5]));
		result.setPendingPaymentCount(nz(health[6]));
		result.setAutoClosedCount(nz(health[7]));
		result.setManualClosedCount(nz(health[8]));
		result.setFollowupPoolByStage(poolByStage);
		return result;
	}

	// Lead Source Split card: per lead origin (CALL / WHATSAPP / WEBSITE / EMAIL /
	// OTHER) the leads received today, leads won today, cohort conversion % and
	// sales collected (min of actual/booking per won lead, same as leaderboard).
	public List<DashboardRequestObject> leadSourceSplit(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		String ownerId = team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");

		List<Object[]> rows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT COALESCE(LD.leadOrigine, 'OTHER'), "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate THEN CASE WHEN LD.upgradeRootId IS NULL THEN 1 ELSE 0 END ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate "
						+ "     THEN CASE WHEN LD.upgradeRootId IS NOT NULL THEN COALESCE(LD.upgradeReceivedMargin, 0) WHEN LD.actualAmount > 0 AND LD.bookingAmount > 0 THEN CASE WHEN LD.actualAmount < LD.bookingAmount THEN LD.actualAmount ELSE LD.bookingAmount END WHEN LD.actualAmount > 0 THEN LD.actualAmount ELSE COALESCE(LD.bookingAmount, 0) END ELSE 0 END) "
						+ "FROM LeadDetails LD WHERE " + ownerFilter
						+ " AND ((LD.createdAt >= :startDate AND LD.createdAt < :endDate) "
						+ "     OR (LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate)) "
						+ "GROUP BY COALESCE(LD.leadOrigine, 'OTHER')", Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.getResultList();

		List<DashboardRequestObject> sources = new ArrayList<>();
		for (Object[] row : rows) {
			long leads = nz(row[1]);
			long won = nz(row[2]);
			DashboardRequestObject item = new DashboardRequestObject();
			item.setSource(row[0] == null ? "OTHER" : row[0].toString());
			item.setLeads(leads);
			item.setWon(won);
			item.setConvPct(pct(won, leads));
			item.setRevenue(nz(row[3]));
			sources.add(item);
		}
		sources.sort((a, b) -> Long.compare(b.getLeads(), a.getLeads()));
		return sources;
	}

	// ─────────────────────────────────────────────────────────────────────
	// Sales Dashboard command-center cards (mirrors the reference dashboard):
	// daily trend, lead funnel, lost analysis, conversion speed, alerts.
	// ─────────────────────────────────────────────────────────────────────

	private LocalDate toLocalDate(Date date, ZoneId zone) {
		return date == null ? null : date.toInstant().atZone(zone).toLocalDate();
	}

	// Sales value of a booking = the amount actually collected.
	// Reference rule: when both actual and booking are present, use the smaller.
	// If only one side is filled, fall back to that side. Upgrade rows contribute
	// only their received margin. Same rule as the KPI strip / leaderboard queries.
	private long saleValue(Long upgradeRootId, Number margin, Number actual, Number booking) {
		if (upgradeRootId != null) {
			return margin == null ? 0L : margin.longValue();
		}
		long a = actual == null ? 0L : actual.longValue();
		long b = booking == null ? 0L : booking.longValue();
		if (a > 0 && b > 0) {
			return Math.min(a, b);
		}
		return a > 0 ? a : b;
	}

	private long bookingValue(Number booking, Number bookingGst) {
		if (bookingGst != null && bookingGst.longValue() > 0) {
			return bookingGst.longValue();
		}
		return booking == null ? 0L : booking.longValue();
	}

	// Daily Trend card: leads created, conversions won and sales collected for
	// each of the last 14 Asia/Kolkata calendar days.
	public List<TrendPoint> dailyTrend(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.minusDays(13).atStartOfDay(zone).toInstant());
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		String ownerId = team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");

		List<Object[]> rows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT LD.createdAt, LD.changeStatusDate, LD.status, LD.actualAmount, LD.bookingAmount, "
						+ "LD.upgradeRootId, LD.upgradeReceivedMargin "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND ((LD.createdAt >= :startDate) "
						+ "     OR (LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate))", Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("startDate", startDate)
				.getResultList();

		Map<String, TrendPoint> byDay = new LinkedHashMap<>();
		for (int i = 13; i >= 0; i--) {
			LocalDate day = today.minusDays(i);
			byDay.put(day.toString(), new TrendPoint(day.toString(), 0L, 0L, 0L));
		}
		for (Object[] row : rows) {
			Date createdAt = (Date) row[0];
			Date changeStatusDate = (Date) row[1];
			String status = (String) row[2];
			Long upgradeRootId = (Long) row[5];
			long sale = saleValue(upgradeRootId, (Number) row[6], (Number) row[3], (Number) row[4]);
			if (createdAt != null && upgradeRootId == null) {
				TrendPoint t = byDay.get(toLocalDate(createdAt, zone).toString());
				if (t != null) {
					t.setLeads(t.getLeads() + 1);
				}
			}
			if (changeStatusDate != null && status != null && wonStatuses.contains(status)) {
				TrendPoint t = byDay.get(toLocalDate(changeStatusDate, zone).toString());
				if (t != null) {
					t.setWon(t.getWon() + 1);
					t.setSales(t.getSales() + sale);
				}
			}
		}
		return new ArrayList<>(byDay.values());
	}

	// Lead Funnel card: cohort outcome of today's leads — every lead received
	// today distributed across pipeline status stages, hot, follow-up, pending
	// payment, won and lost. Values are booking amounts.
	public List<FunnelStage> leadFunnel(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		String ownerId = team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");
		List<String> closedStatuses = List.of(Status.WON.name(), "ASSIGNED", "LOST");

		List<Object[]> rows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT LD.status, LD.secondStatus, LD.nextFollowupDate, LD.pickupDateTime, "
						+ "LD.bookingAmount, LD.bookingAmountWithGst "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND LD.createdAt >= :startDate AND LD.createdAt < :endDate AND LD.upgradeRootId IS NULL",
						Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.getResultList();

		Map<String, long[]> statusStages = new LinkedHashMap<>();
		long received = 0, hot = 0, inFollowup = 0, pendingPayment = 0, won = 0, lost = 0;
		long receivedValue = 0, hotValue = 0, fuValue = 0, ppValue = 0, wonValue = 0, lostValue = 0;
		for (Object[] row : rows) {
			String status = row[0] == null ? "UNKNOWN" : row[0].toString();
			String secondStatus = row[1] == null ? "" : row[1].toString();
			Date nextFu = (Date) row[2];
			Date pickup = (Date) row[3];
			long value = bookingValue((Number) row[4], (Number) row[5]);
			received++;
			receivedValue += value;
			boolean open = !closedStatuses.contains(status);
			if ("LOST".equals(status)) {
				lost++;
				lostValue += value;
			} else if (wonStatuses.contains(status)) {
				won++;
				wonValue += value;
			} else if (open && today.equals(toLocalDate(pickup, zone))) {
				// Hot Lead tab rule: created day == pickup day (cohort is
				// created today, so pickup today means same-day requirement).
				hot++;
				hotValue += value;
			} else if (open && nextFu != null) {
				inFollowup++;
				fuValue += value;
			} else if (open && "PENDING_PAYMENT".equals(secondStatus)) {
				pendingPayment++;
				ppValue += value;
			} else if (open) {
				long[] agg = statusStages.computeIfAbsent(status, k -> new long[2]);
				agg[0]++;
				agg[1] += value;
			}
		}

		List<FunnelStage> funnel = new ArrayList<>();
		funnel.add(new FunnelStage("Received", received, receivedValue));
		statusStages.entrySet().stream()
				.sorted((a, b) -> Long.compare(b.getValue()[0], a.getValue()[0]))
				.forEach(e -> funnel.add(new FunnelStage(prettyStage(e.getKey()), e.getValue()[0], e.getValue()[1])));
		funnel.add(new FunnelStage("Hot", hot, hotValue));
		funnel.add(new FunnelStage("In Follow-up", inFollowup, fuValue));
		funnel.add(new FunnelStage("Pending Payment", pendingPayment, ppValue));
		funnel.add(new FunnelStage("Won", won, wonValue));
		funnel.add(new FunnelStage("Lost", lost, lostValue));
		return funnel;
	}

	private String prettyStage(String status) {
		String value = status.trim();
		if (value.isEmpty()) {
			return "Unknown";
		}
		return value.charAt(0) + value.substring(1).toLowerCase(Locale.ENGLISH).replace('_', ' ');
	}

	// Lost Lead Analysis card: today's LOST leads classified from their dates
	// (the CRM has no explicit lost-reason field):
	// pickup day before close day -> auto-closed (requirement date crossed);
	// created day == close day -> same-day decline; a follow-up date already
	// past at close -> died after missed follow-up; else died during follow-up.
	public List<BucketStat> lostAnalysis(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		String ownerId = team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();

		List<Object[]> rows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT LD.createdAt, LD.changeStatusDate, LD.pickupDateTime, LD.nextFollowupDate, "
						+ "LD.actualAmount, LD.bookingAmount, LD.upgradeRootId, LD.upgradeReceivedMargin "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND LD.status = 'LOST' AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate",
						Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.getResultList();

		Map<String, BucketStat> buckets = new LinkedHashMap<>();
		buckets.put("Auto-closed — requirement date crossed",
				new BucketStat("Auto-closed — requirement date crossed", 0L, 0L));
		buckets.put("Same-day decline", new BucketStat("Same-day decline", 0L, 0L));
		buckets.put("Died after missed follow-up", new BucketStat("Died after missed follow-up", 0L, 0L));
		buckets.put("Died during follow-up", new BucketStat("Died during follow-up", 0L, 0L));
		for (Object[] row : rows) {
			LocalDate created = toLocalDate((Date) row[0], zone);
			LocalDate closed = toLocalDate((Date) row[1], zone);
			LocalDate pickup = toLocalDate((Date) row[2], zone);
			Date nextFu = (Date) row[3];
			String cls;
			if (pickup != null && closed != null && pickup.isBefore(closed)) {
				cls = "Auto-closed — requirement date crossed";
			} else if (created != null && created.equals(closed)) {
				cls = "Same-day decline";
			} else if (nextFu != null && toLocalDate(nextFu, zone).isBefore(today)) {
				cls = "Died after missed follow-up";
			} else {
				cls = "Died during follow-up";
			}
			BucketStat stat = buckets.get(cls);
			stat.setCount(stat.getCount() + 1);
			stat.setValue(stat.getValue()
					+ saleValue((Long) row[6], (Number) row[7], (Number) row[4], (Number) row[5]));
		}
		return new ArrayList<>(buckets.values());
	}

	// Conversion Speed card: today's conversions bucketed by the number of
	// days between lead creation and the ->WON status change.
	public List<BucketStat> convSpeed(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		String ownerId = team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");

		List<Object[]> rows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT LD.createdAt, LD.changeStatusDate, LD.actualAmount, LD.bookingAmount, "
						+ "LD.upgradeRootId, LD.upgradeReceivedMargin "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate",
						Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.getResultList();

		List<BucketStat> buckets = new ArrayList<>();
		buckets.add(new BucketStat("Same day", 0L, 0L));
		buckets.add(new BucketStat("1–2 days", 0L, 0L));
		buckets.add(new BucketStat("3–7 days", 0L, 0L));
		buckets.add(new BucketStat("8+ days", 0L, 0L));
		for (Object[] row : rows) {
			LocalDate created = toLocalDate((Date) row[0], zone);
			LocalDate closed = toLocalDate((Date) row[1], zone);
			if (created == null || closed == null) {
				continue;
			}
			long days = ChronoUnit.DAYS.between(created, closed);
			BucketStat stat = days <= 0 ? buckets.get(0) : days <= 2 ? buckets.get(1) : days <= 7 ? buckets.get(2) : buckets.get(3);
			stat.setCount(stat.getCount() + 1);
			stat.setValue(stat.getValue()
					+ saleValue((Long) row[4], (Number) row[5], (Number) row[2], (Number) row[3]));
		}
		return buckets;
	}

	// Attention Required panel: today's actionable alerts — hot leads, pickups
	// within the hour, pending closures, untouched leads, missing requirement
	// dates and agents with no conversion yet. SUPERADMIN gets the whole team
	// view; any other role gets only their own (the owner filter restricts it).
	public List<DashboardAlert> dashAlerts(DashboardRequestObject dashboardRequest) {
		ZoneId zone = ZoneId.of("Asia/Kolkata");
		LocalDate today = LocalDate.now(zone);
		Date startDate = Date.from(today.atStartOfDay(zone).toInstant());
		Date endDate = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		Date tomorrowStart = Date.from(today.plusDays(1).atStartOfDay(zone).toInstant());
		Date dayAfterStart = Date.from(today.plusDays(2).atStartOfDay(zone).toInstant());
		Date now = new Date();
		Date cutoff = new Date(now.getTime() - 24 * 3600_000L);
		Date inOneHour = new Date(now.getTime() + 3600_000L);
		boolean team = isSuperadmin(dashboardRequest);
		String ownerFilter = team ? "LD.superadminId = :ownerId" : "LD.createdBy = :ownerId";
		String ownerId = team ? dashboardRequest.getSuperadminId() : dashboardRequest.getCreatedBy();
		List<String> wonStatuses = List.of(Status.WON.name(), "ASSIGNED");
		List<String> closedStatuses = List.of(Status.WON.name(), "ASSIGNED", "LOST");
		SimpleDateFormat timeFmt = new SimpleDateFormat("h:mm a", Locale.ENGLISH);
		timeFmt.setTimeZone(java.util.TimeZone.getTimeZone(zone));

		// Hot leads today: created today, pickup today, still open (the CRM
		// Hot Lead tab rule). Ordered by pickup so the queue reads earliest first.
		List<Object[]> hotRows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT COALESCE(LD.pseudoName, LD.createdBy), LD.createdByName, LD.customeName, LD.pickupDateTime "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND LD.status NOT IN :closedStatuses "
						+ "AND LD.createdAt >= :startDate AND LD.createdAt < :endDate "
						+ "AND LD.pickupDateTime >= :startDate AND LD.pickupDateTime < :endDate "
						+ "ORDER BY LD.pickupDateTime ASC", Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("closedStatuses", closedStatuses)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.getResultList();

		// Pending closures: open leads with pickup today / tomorrow that are NOT
		// hot (hot leads already have their own alert).
		List<Object[]> pcRows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT COALESCE(LD.pseudoName, LD.createdBy), LD.createdByName, LD.customeName, LD.pickupDateTime "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND LD.status NOT IN :closedStatuses "
						+ "AND ((LD.pickupDateTime >= :startDate AND LD.pickupDateTime < :endDate "
						+ "      AND NOT (LD.createdAt >= :startDate AND LD.createdAt < :endDate)) "
						+ "     OR (LD.pickupDateTime >= :tomorrowStart AND LD.pickupDateTime < :dayAfterStart)) "
						+ "ORDER BY LD.pickupDateTime ASC", Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("closedStatuses", closedStatuses)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.setParameter("tomorrowStart", tomorrowStart)
				.setParameter("dayAfterStart", dayAfterStart)
				.getResultList();

		// Per-agent outcomes for today: leads received, won, untouched (>24h,
		// no status movement) and missing requirement dates.
		List<Object[]> agentRows = leadDetailsDao.getEntityManager()
				.createQuery("SELECT COALESCE(LD.pseudoName, LD.createdBy), MAX(LD.createdByName), "
						+ "SUM(CASE WHEN LD.createdAt >= :startDate AND LD.createdAt < :endDate AND LD.upgradeRootId IS NULL THEN 1 ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate AND LD.upgradeRootId IS NULL THEN 1 ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.createdAt < :cutoff AND (LD.changeStatusDate IS NULL OR LD.changeStatusDate <= LD.createdAt) THEN 1 ELSE 0 END), "
						+ "SUM(CASE WHEN LD.status NOT IN :closedStatuses AND LD.createdAt < :cutoff AND LD.pickupDateTime IS NULL THEN 1 ELSE 0 END) "
						+ "FROM LeadDetails LD WHERE " + ownerFilter + " "
						+ "AND ((LD.createdAt >= :startDate AND LD.createdAt < :endDate) "
						+ "     OR (LD.status IN :wonStatuses AND LD.changeStatusDate >= :startDate AND LD.changeStatusDate < :endDate) "
						+ "     OR (LD.status NOT IN :closedStatuses AND LD.createdAt < :cutoff)) "
						+ "GROUP BY COALESCE(LD.pseudoName, LD.createdBy)", Object[].class)
				.setParameter("ownerId", ownerId)
				.setParameter("wonStatuses", wonStatuses)
				.setParameter("closedStatuses", closedStatuses)
				.setParameter("startDate", startDate)
				.setParameter("endDate", endDate)
				.setParameter("cutoff", cutoff)
				.getResultList();

		List<DashboardAlert> alerts = new ArrayList<>();
		Map<String, List<Object[]>> hotByAgent = groupByAgent(hotRows);
		Map<String, List<Object[]>> pcByAgent = groupByAgent(pcRows);

		// Sub-queues used by both the per-agent and the team-rollup alerts.
		Map<String, List<Object[]>> soonByAgent = new LinkedHashMap<>();
		for (Map.Entry<String, List<Object[]>> entry : hotByAgent.entrySet()) {
			List<Object[]> soon = new ArrayList<>();
			for (Object[] lead : entry.getValue()) {
				if (lead[3] != null && ((Date) lead[3]).after(now) && !((Date) lead[3]).after(inOneHour)) {
					soon.add(lead);
				}
			}
			if (!soon.isEmpty()) {
				soonByAgent.put(entry.getKey(), soon);
			}
		}
		Map<String, List<Object[]>> pcTodayByAgent = new LinkedHashMap<>();
		for (Map.Entry<String, List<Object[]>> entry : pcByAgent.entrySet()) {
			List<Object[]> todayLeads = new ArrayList<>();
			for (Object[] lead : entry.getValue()) {
				if (lead[3] != null && !((Date) lead[3]).before(startDate) && ((Date) lead[3]).before(endDate)) {
					todayLeads.add(lead);
				}
			}
			if (!todayLeads.isEmpty()) {
				pcTodayByAgent.put(entry.getKey(), todayLeads);
			}
		}

		// Hot leads, pickups within the hour, pending closures.
		for (Map.Entry<String, List<Object[]>> entry : hotByAgent.entrySet()) {
			List<Object[]> leads = entry.getValue();
			String label = agentLabel(team, leads.get(0), entry.getKey());
			List<Object[]> soon = new ArrayList<>();
			for (Object[] lead : leads) {
				if (lead[3] != null && ((Date) lead[3]).after(now) && !((Date) lead[3]).after(inOneHour)) {
					soon.add(lead);
				}
			}
			if (!soon.isEmpty()) {
				alerts.add(new DashboardAlert("critical", "hot-soon",
						agentPrefix(label) + "pickup within 1 hour — " + queueDesc(soon, timeFmt, now)
								+ (leads.size() > soon.size() ? " (of " + leads.size() + " hot today)" : "") + " — confirm now",
						entry.getKey(), !team));
			}
			alerts.add(new DashboardAlert("critical", "hot-today",
					agentPrefix(label) + leads.size() + " hot lead" + (leads.size() > 1 ? "s" : "") + " today — "
							+ queueDesc(leads, timeFmt, now) + " — call & close before end of day",
					entry.getKey(), !team));
		}
		for (Map.Entry<String, List<Object[]>> entry : pcByAgent.entrySet()) {
			List<Object[]> leads = entry.getValue();
			List<Object[]> todayLeads = new ArrayList<>();
			for (Object[] lead : leads) {
				if (lead[3] != null && !((Date) lead[3]).before(startDate) && ((Date) lead[3]).before(endDate)) {
					todayLeads.add(lead);
				}
			}
			String label = agentLabel(team, leads.get(0), entry.getKey());
			if (!todayLeads.isEmpty()) {
				alerts.add(new DashboardAlert("warning", "pending-closure",
						agentPrefix(label) + todayLeads.size() + " pending closure" + (todayLeads.size() > 1 ? "s" : "")
								+ " with pickup today — " + queueDesc(todayLeads, timeFmt, now)
								+ " — close once service is done",
						entry.getKey(), !team));
			}
			long tomorrowCount = leads.size() - todayLeads.size();
			if (tomorrowCount > 0) {
				alerts.add(new DashboardAlert("info", "pending-closure",
						agentPrefix(label) + tomorrowCount + " pending closure" + (tomorrowCount > 1 ? "s" : "")
								+ " scheduled for pickup tomorrow",
						entry.getKey(), !team));
			}
		}

		// Team rollup alerts (management only): the same queues at team level
		// with per-agent splits — the reference board shows these alongside the
		// per-agent cards.
		if (team) {
			appendTeamAlert(alerts, "critical", "hot-today", hotByAgent, "hot lead today", "hot leads today");
			appendTeamAlert(alerts, "critical", "hot-soon", soonByAgent, "hot-lead pickup within 1 hour",
					"hot-lead pickups within 1 hour");
			appendTeamAlert(alerts, "warning", "pending-closure", pcTodayByAgent, "pending closure with pickup today",
					"pending closures with pickup today");
			Map<String, List<Object[]>> pcTomorrowByAgent = new LinkedHashMap<>();
			for (Map.Entry<String, List<Object[]>> entry : pcByAgent.entrySet()) {
				List<Object[]> tomorrowLeads = new ArrayList<>();
				for (Object[] lead : entry.getValue()) {
					if (lead[3] != null && !((Date) lead[3]).before(tomorrowStart)
							&& ((Date) lead[3]).before(dayAfterStart)) {
						tomorrowLeads.add(lead);
					}
				}
				if (!tomorrowLeads.isEmpty()) {
					pcTomorrowByAgent.put(entry.getKey(), tomorrowLeads);
				}
			}
			appendTeamAlert(alerts, "info", "pending-closure", pcTomorrowByAgent,
					"pending closure scheduled for pickup tomorrow",
					"pending closures scheduled for pickup tomorrow");
		}

		// Per-agent outcome nudges (team view attributes each alert by name; an
		// agent only ever sees their own because the owner filter restricts it).
		for (Object[] row : agentRows) {
			String pseudo = row[0] == null ? "" : row[0].toString();
			String name = row[1] == null || row[1].toString().trim().isEmpty() ? pseudo : row[1].toString().trim();
			long leadsToday = nz(row[2]);
			long wonToday = nz(row[3]);
			long untouched = nz(row[4]);
			long missingPickup = nz(row[5]);
			if (untouched > 0) {
				alerts.add(new DashboardAlert("critical", "untouched",
						(team ? name + ": " : "") + untouched + " lead" + (untouched > 1 ? "s" : "") + " untouched > 24h",
						pseudo, false));
			}
			if (missingPickup > 0) {
				alerts.add(new DashboardAlert("warning", "missing-req",
						(team ? name + ": " : "") + missingPickup + " open lead" + (missingPickup > 1 ? "s" : "")
								+ " missing requirement date",
						pseudo, false));
			}
			if (leadsToday > 0 && wonToday == 0) {
				alerts.add(new DashboardAlert("info", "no-conv",
						(team ? name + ": " : "") + leadsToday + " leads today, no conversion yet",
						pseudo, !team));
			}
		}

		// Team pace nudge for management.
		if (team) {
			List<DashboardRequestObject> targets = saleVsTarget(dashboardRequest);
			if (targets.size() >= 4) {
				DashboardRequestObject month = targets.get(3);
				if (month.getTargetPacePct() != null
						&& month.getTargetAchievementPct() + 5 < month.getTargetPacePct()) {
					alerts.add(new DashboardAlert("critical", "team",
							"Team month pace behind: " + month.getTargetAchievementPct() + "% achieved vs "
									+ month.getTargetPacePct() + "% of the period elapsed",
							null, false));
				}
			}
		}

		// Fold priority first (the actionable order), severity second.
		Map<String, Integer> kindRank = Map.of("no-conv", 0, "hot-soon", 1, "hot-today", 2, "pending-closure", 3,
				"untouched", 4, "missing-req", 5, "team", 6);
		Map<String, Integer> severityRank = Map.of("critical", 0, "warning", 1, "info", 2);
		alerts.sort((a, b) -> {
			int byKind = Integer.compare(kindRank.getOrDefault(a.getKind(), 9),
					kindRank.getOrDefault(b.getKind(), 9));
			return byKind != 0 ? byKind
					: Integer.compare(severityRank.getOrDefault(a.getSeverity(), 9),
							severityRank.getOrDefault(b.getSeverity(), 9));
		});
		return alerts;
	}

	private Map<String, List<Object[]>> groupByAgent(List<Object[]> rows) {
		Map<String, List<Object[]>> grouped = new LinkedHashMap<>();
		for (Object[] row : rows) {
			String key = row[0] == null ? "" : row[0].toString();
			grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(row);
		}
		return grouped;
	}

	// Team-level rollup alert: "6 hot leads today — Priyanka: 4 · Pavitra: 2".
	private void appendTeamAlert(List<DashboardAlert> alerts, String severity, String kind,
			Map<String, List<Object[]>> byAgent, String singular, String plural) {
		long total = 0;
		for (List<Object[]> leads : byAgent.values()) {
			total += leads.size();
		}
		if (total == 0) {
			return;
		}
		alerts.add(new DashboardAlert(severity, kind,
				total + " " + (total > 1 ? plural : singular) + " — " + splitDesc(byAgent), null, false));
	}

	private String splitDesc(Map<String, List<Object[]>> byAgent) {
		List<Map.Entry<String, List<Object[]>>> entries = new ArrayList<>(byAgent.entrySet());
		entries.sort((a, b) -> Integer.compare(b.getValue().size(), a.getValue().size()));
		StringBuilder desc = new StringBuilder();
		for (Map.Entry<String, List<Object[]>> entry : entries) {
			String name = entry.getValue().get(0)[1] == null ? entry.getKey()
					: entry.getValue().get(0)[1].toString().trim();
			if (name.isEmpty()) {
				name = entry.getKey();
			}
			if (desc.length() > 0) {
				desc.append(" · ");
			}
			desc.append(name).append(": ").append(entry.getValue().size());
		}
		return desc.toString();
	}

	private String agentLabel(boolean team, Object[] row, String fallback) {
		if (!team) {
			return "";
		}
		String name = row[1] == null ? "" : row[1].toString().trim();
		return name.isEmpty() ? fallback : name;
	}

	private String agentPrefix(String agentLabel) {
		return !agentLabel.isEmpty() ? agentLabel + ": " : "";
	}

	private String queueDesc(List<Object[]> leads, SimpleDateFormat timeFmt, Date now) {
		StringBuilder desc = new StringBuilder();
		for (int i = 0; i < Math.min(3, leads.size()); i++) {
			if (i > 0) {
				desc.append(", ");
			}
			Object[] row = leads.get(i);
			String customer = row[2] == null ? "" : row[2].toString().trim();
			desc.append(customer.isEmpty() ? "Customer" : customer);
			if (row[3] != null) {
				Date pickup = (Date) row[3];
				desc.append(' ').append(timeFmt.format(pickup));
				long mins = (pickup.getTime() - now.getTime()) / 60000L;
				if (mins > 0 && mins <= 60) {
					desc.append(" (in ").append(Math.max(1, mins)).append("m)");
				}
			}
		}
		if (leads.size() > 3) {
			desc.append(" +").append(leads.size() - 3).append(" more");
		}
		return desc.toString();
	}

}
