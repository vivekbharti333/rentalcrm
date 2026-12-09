package com.datfusrental.object.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * One row of the Sales Dashboard "Attention Required" panel. Severity drives
 * the colour, kind drives the fold priority and the icon treatment.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DashboardAlert {

	/** critical | warning | info */
	private String severity;
	/** no-conv | hot-soon | hot-today | pending-closure | untouched | missing-req | team */
	private String kind;
	private String text;
	/** Owning agent (CRM pseudoName); null = team-level alert. */
	private String pseudoName;
	/** Personal nudge shown only in that agent's own view. */
	private Boolean agentOnly;

}
