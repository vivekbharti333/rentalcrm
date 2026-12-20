package com.datfusrental.entities;

import java.util.Date;

import javax.persistence.Column;
import javax.persistence.Entity;
import javax.persistence.GeneratedValue;
import javax.persistence.GenerationType;
import javax.persistence.Id;
import javax.persistence.Table;
import javax.persistence.UniqueConstraint;

import org.hibernate.annotations.UpdateTimestamp;

import lombok.Data;

@Entity
@Table(name = "agent_targets", uniqueConstraints = {
		@UniqueConstraint(name = "agent_month_idx", columnNames = {"superadmin_id", "agent_pseudo", "month"})
})
@Data
public class AgentTargets {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "id")
	private Long id;

	@Column(name = "superadmin_id", nullable = false, length = 128)
	private String superadminId;

	@Column(name = "agent_pseudo", nullable = false, length = 128)
	private String agentPseudo;

	@Column(name = "month", nullable = false, length = 7)
	private String month = "default";

	@Column(name = "daily", nullable = false)
	private Integer daily = 12000;

	@Column(name = "weekly", nullable = false)
	private Integer weekly = 72000;

	@Column(name = "biweekly", nullable = false)
	private Integer biweekly = 144000;

	@Column(name = "monthly", nullable = false)
	private Integer monthly = 288000;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private Date updatedAt;
}
