package com.datfusrental.dao;

import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Repository;

import com.datfusrental.entities.AgentTargets;

@Repository
public class AgentTargetsDao extends BaseDao<AgentTargets> {

	public List<AgentTargets> findBySuperadminId(String superadminId) {
		return entityManager.createQuery("SELECT t FROM AgentTargets t WHERE t.superadminId = :company ORDER BY t.agentPseudo, t.month DESC", AgentTargets.class)
				.setParameter("company", superadminId)
				.getResultList();
	}

	public Optional<AgentTargets> findByAgentAndMonth(String superadminId, String agentPseudo, String month) {
		return entityManager.createQuery("SELECT t FROM AgentTargets t WHERE t.superadminId = :company "
				+ "AND t.agentPseudo = :agent AND t.month = :month", AgentTargets.class)
				.setParameter("company", superadminId)
				.setParameter("agent", agentPseudo)
				.setParameter("month", month)
				.getResultList().stream().findFirst();
	}
}
