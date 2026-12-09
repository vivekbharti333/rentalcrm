package com.datfusrental.object.response;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * One bucket of a Sales Dashboard distribution card (Lost Lead Analysis and
 * Conversion Speed): the bucket label, lead count and sale value inside it.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class BucketStat {

	private String bucket;
	private Long count;
	private Long value;

}
