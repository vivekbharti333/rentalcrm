package com.datfusrental.services;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.datfusrental.exceptions.BizException;
import com.datfusrental.helper.DashboardHelper;
import com.datfusrental.helper.UserHelper;
import com.datfusrental.object.request.DashboardRequestObject;
import com.datfusrental.object.request.Request;

@Service
public class DashboardService {

	@Autowired
	private DashboardHelper dashboardHelper;

	@Autowired
	private UserHelper userHelper;

	public DashboardRequestObject dashCount(Request<DashboardRequestObject> dashboardRequestObject)
			throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);

		if (dashboardRequest.getRoleType() != null) {
			dashboardRequest.setTotalNoOfUser(userHelper.getActiveAndInactiveUserCount(dashboardRequest));
		}
		dashboardHelper.populateTodayCounts(dashboardRequest);

		return dashboardRequest;
	}
	
	public List<DashboardRequestObject> saleVsTarget(Request<DashboardRequestObject> dashboardRequestObject) throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);

		return dashboardHelper.saleVsTarget(dashboardRequest);
	}

	public List<DashboardRequestObject> getTodayWonSummaryByCreatedBy(
			Request<DashboardRequestObject> dashboardRequestObject) throws BizException {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null
				? null
				: dashboardRequestObject.getPayload();
		return dashboardHelper.getTodayWonSummaryByCreatedBy(dashboardRequest);
	}

	public DashboardRequestObject followupHealth(Request<DashboardRequestObject> dashboardRequestObject)
			throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);
		return dashboardHelper.followupHealth(dashboardRequest);
	}

	public List<DashboardRequestObject> leadSourceSplit(Request<DashboardRequestObject> dashboardRequestObject)
			throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);
		return dashboardHelper.leadSourceSplit(dashboardRequest);
	}

	public List<com.datfusrental.object.response.TrendPoint> dailyTrend(
			Request<DashboardRequestObject> dashboardRequestObject) throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);
		return dashboardHelper.dailyTrend(dashboardRequest);
	}

	public List<com.datfusrental.object.response.FunnelStage> leadFunnel(
			Request<DashboardRequestObject> dashboardRequestObject) throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);
		return dashboardHelper.leadFunnel(dashboardRequest);
	}

	public List<com.datfusrental.object.response.BucketStat> lostAnalysis(
			Request<DashboardRequestObject> dashboardRequestObject) throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);
		return dashboardHelper.lostAnalysis(dashboardRequest);
	}

	public List<com.datfusrental.object.response.BucketStat> convSpeed(
			Request<DashboardRequestObject> dashboardRequestObject) throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);
		return dashboardHelper.convSpeed(dashboardRequest);
	}

	public List<com.datfusrental.object.response.DashboardAlert> dashAlerts(
			Request<DashboardRequestObject> dashboardRequestObject) throws BizException, Exception {
		DashboardRequestObject dashboardRequest = dashboardRequestObject == null ? null : dashboardRequestObject.getPayload();
		dashboardHelper.validateDashboardRequest(dashboardRequest);
		return dashboardHelper.dashAlerts(dashboardRequest);
	}


}
