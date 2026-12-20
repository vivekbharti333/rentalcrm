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
@Table(name = "app_config", uniqueConstraints = {
		@UniqueConstraint(name = "company_config_idx", columnNames = {"superadmin_id", "config_key"})
})
@Data
public class AppConfig {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	@Column(name = "id")
	private Long id;

	@Column(name = "superadmin_id", nullable = false, length = 128)
	private String superadminId;

	@Column(name = "config_key", nullable = false, length = 64)
	private String configKey;

	@Column(name = "config_value", nullable = false, length = 512)
	private String configValue;

	@UpdateTimestamp
	@Column(name = "updated_at", nullable = false)
	private Date updatedAt;
}
