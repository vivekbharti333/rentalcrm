package com.datfusrental.object.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * One day of the Sales Dashboard "Daily Trend" chart: leads created that day,
 * conversions won that day and the sales collected for those conversions.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class TrendPoint {

	/** YYYY-MM-DD (Asia/Kolkata calendar day). */
	private String date;
	private Long leads;
	private Long won;
	private Long sales;

}
