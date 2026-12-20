package com.datfusrental.dao;

import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Repository;

import com.datfusrental.entities.AppConfig;

@Repository
public class AppConfigDao extends BaseDao<AppConfig> {

	public List<AppConfig> findBySuperadminId(String superadminId) {
		return entityManager.createQuery("SELECT t FROM AppConfig t WHERE t.superadminId = :company", AppConfig.class)
				.setParameter("company", superadminId)
				.getResultList();
	}

	public Optional<AppConfig> findByKey(String superadminId, String configKey) {
		return entityManager.createQuery("SELECT t FROM AppConfig t WHERE t.superadminId = :company "
				+ "AND t.configKey = :key", AppConfig.class)
				.setParameter("company", superadminId)
				.setParameter("key", configKey)
				.getResultList().stream().findFirst();
	}
}
