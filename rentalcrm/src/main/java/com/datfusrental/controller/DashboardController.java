package com.datfusrental.controller;

import java.util.List;

import javax.servlet.http.HttpServletRequest;

import org.apache.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;

import com.datfusrental.constant.Constant;
import com.datfusrental.exceptions.BizException;
import com.datfusrental.object.request.DashboardRequestObject;
import com.datfusrental.object.request.Request;
import com.datfusrental.object.response.GenricResponse;
import com.datfusrental.object.response.Response;
import com.datfusrental.services.DashboardService;

@CrossOrigin(origins = "*")
@RestController
public class DashboardController {

	private final Logger logger = Logger.getLogger(this.getClass().getName());

	@Autowired
	private DashboardService dashboardService;


	@RequestMapping(path = "dashCount", method = RequestMethod.POST)
	public Response<DashboardRequestObject> dashCount(@RequestBody Request<DashboardRequestObject> dashboardRequestObject,
			HttpServletRequest request) {
		GenricResponse<DashboardRequestObject> responseObj = new GenricResponse<DashboardRequestObject>();
		try {
			DashboardRequestObject responce = dashboardService.dashCount(dashboardRequestObject);
			return responseObj.createSuccessResponse(responce, Constant.SUCCESS_CODE);
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}
	
	@RequestMapping(path = "saleVsTarget", method = RequestMethod.POST)
	public Response<DashboardRequestObject> saleVsTarget(@RequestBody Request<DashboardRequestObject> dashboardRequestObject,
			HttpServletRequest request) {
		GenricResponse<DashboardRequestObject> responseObj = new GenricResponse<DashboardRequestObject>();
		try {
			List<DashboardRequestObject> targets = dashboardService.saleVsTarget(dashboardRequestObject);
			return responseObj.createListResponse(targets, Constant.SUCCESS_CODE, String.valueOf(targets.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "getTodayWonSummaryByCreatedBy", method = RequestMethod.POST)
	public Response<DashboardRequestObject> getTodayWonSummaryByCreatedBy(
			@RequestBody Request<DashboardRequestObject> dashboardRequestObject, HttpServletRequest request) {
		GenricResponse<DashboardRequestObject> responseObj = new GenricResponse<DashboardRequestObject>();
		try {
			List<DashboardRequestObject> summary = dashboardService
					.getTodayWonSummaryByCreatedBy(dashboardRequestObject);
			return responseObj.createListResponse(summary, Constant.SUCCESS_CODE, String.valueOf(summary.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "followupHealth", method = RequestMethod.POST)
	public Response<DashboardRequestObject> followupHealth(@RequestBody Request<DashboardRequestObject> dashboardRequestObject,
			HttpServletRequest request) {
		GenricResponse<DashboardRequestObject> responseObj = new GenricResponse<DashboardRequestObject>();
		try {
			DashboardRequestObject responce = dashboardService.followupHealth(dashboardRequestObject);
			return responseObj.createSuccessResponse(responce, Constant.SUCCESS_CODE);
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "leadSourceSplit", method = RequestMethod.POST)
	public Response<DashboardRequestObject> leadSourceSplit(@RequestBody Request<DashboardRequestObject> dashboardRequestObject,
			HttpServletRequest request) {
		GenricResponse<DashboardRequestObject> responseObj = new GenricResponse<DashboardRequestObject>();
		try {
			List<DashboardRequestObject> sources = dashboardService.leadSourceSplit(dashboardRequestObject);
			return responseObj.createListResponse(sources, Constant.SUCCESS_CODE, String.valueOf(sources.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "dashTrend", method = RequestMethod.POST)
	public Response<com.datfusrental.object.response.TrendPoint> dashTrend(
			@RequestBody Request<DashboardRequestObject> dashboardRequestObject, HttpServletRequest request) {
		GenricResponse<com.datfusrental.object.response.TrendPoint> responseObj = new GenricResponse<>();
		try {
			List<com.datfusrental.object.response.TrendPoint> trend = dashboardService.dailyTrend(dashboardRequestObject);
			return responseObj.createListResponse(trend, Constant.SUCCESS_CODE, String.valueOf(trend.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "leadFunnel", method = RequestMethod.POST)
	public Response<com.datfusrental.object.response.FunnelStage> leadFunnel(
			@RequestBody Request<DashboardRequestObject> dashboardRequestObject, HttpServletRequest request) {
		GenricResponse<com.datfusrental.object.response.FunnelStage> responseObj = new GenricResponse<>();
		try {
			List<com.datfusrental.object.response.FunnelStage> funnel = dashboardService.leadFunnel(dashboardRequestObject);
			return responseObj.createListResponse(funnel, Constant.SUCCESS_CODE, String.valueOf(funnel.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "lostAnalysis", method = RequestMethod.POST)
	public Response<com.datfusrental.object.response.BucketStat> lostAnalysis(
			@RequestBody Request<DashboardRequestObject> dashboardRequestObject, HttpServletRequest request) {
		GenricResponse<com.datfusrental.object.response.BucketStat> responseObj = new GenricResponse<>();
		try {
			List<com.datfusrental.object.response.BucketStat> buckets = dashboardService.lostAnalysis(dashboardRequestObject);
			return responseObj.createListResponse(buckets, Constant.SUCCESS_CODE, String.valueOf(buckets.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "convSpeed", method = RequestMethod.POST)
	public Response<com.datfusrental.object.response.BucketStat> convSpeed(
			@RequestBody Request<DashboardRequestObject> dashboardRequestObject, HttpServletRequest request) {
		GenricResponse<com.datfusrental.object.response.BucketStat> responseObj = new GenricResponse<>();
		try {
			List<com.datfusrental.object.response.BucketStat> buckets = dashboardService.convSpeed(dashboardRequestObject);
			return responseObj.createListResponse(buckets, Constant.SUCCESS_CODE, String.valueOf(buckets.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

	@RequestMapping(path = "dashAlerts", method = RequestMethod.POST)
	public Response<com.datfusrental.object.response.DashboardAlert> dashAlerts(
			@RequestBody Request<DashboardRequestObject> dashboardRequestObject, HttpServletRequest request) {
		GenricResponse<com.datfusrental.object.response.DashboardAlert> responseObj = new GenricResponse<>();
		try {
			List<com.datfusrental.object.response.DashboardAlert> alerts = dashboardService.dashAlerts(dashboardRequestObject);
			return responseObj.createListResponse(alerts, Constant.SUCCESS_CODE, String.valueOf(alerts.size()));
		} catch (BizException e) {
			return responseObj.createErrorResponse(Constant.BAD_REQUEST_CODE, e.getMessage());
		} catch (Exception e) {
			e.printStackTrace();
			return responseObj.createErrorResponse(Constant.INTERNAL_SERVER_ERR, e.getMessage());
		}
	}

}
