package com.datfusrental.object.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * One stage of the Sales Dashboard "Lead Funnel" card (cohort outcome of
 * today's leads): the stage label, how many leads sit in it and the booking
 * value attached to those leads.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class FunnelStage {

	private String stage;
	private Long count;
	private Long value;

}
