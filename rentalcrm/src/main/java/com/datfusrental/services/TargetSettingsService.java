package com.datfusrental.services;

import java.util.*;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import com.datfusrental.dao.AgentTargetsDao;
import com.datfusrental.dao.AppConfigDao;
import com.datfusrental.entities.AgentTargets;
import com.datfusrental.entities.AppConfig;
import com.datfusrental.entities.User;
import com.datfusrental.helper.UserHelper;
import com.datfusrental.enums.Status;
import com.datfusrental.exceptions.BizException;
import com.datfusrental.object.request.TargetSettings;
import com.datfusrental.object.request.TargetSettings.*;
import com.fasterxml.jackson.databind.ObjectMapper;

@Service
public class TargetSettingsService {
    @PersistenceContext(unitName = "PERSISTENCE")
    private EntityManager em;
    private final UserHelper users;
    private final ObjectMapper mapper;

    private final AgentTargetsDao agentTargetsDao;
    private final AppConfigDao appConfigDao;

    public TargetSettingsService(UserHelper users, ObjectMapper mapper,
                                 AgentTargetsDao agentTargetsDao, AppConfigDao appConfigDao) {
        this.agentTargetsDao = agentTargetsDao;
        this.appConfigDao = appConfigDao;
        this.users = users;
        this.mapper = mapper;
    }

    public User viewer() throws BizException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        User actor = auth == null ? null : users.getUserDetailsByLoginIdAndStatus(auth.getName());
        if (actor == null || company(actor) == null || company(actor).isBlank())
            throw new BizException(403, "A valid organization login is required.");
        return actor;
    }

    public static String company(User actor) {
        return "SUPERADMIN".equalsIgnoreCase(actor.getRoleType()) ? actor.getLoginId() : actor.getSuperadminId();
    }

    public static boolean manager(User actor) {
        String role = Objects.toString(actor.getRoleType(), "").trim().toUpperCase(Locale.ROOT).replace(' ', '_');
        return Set.of("SUPERADMIN", "ADMIN", "TEAM_LEADER").contains(role);
    }

    private String managementCompany() throws BizException {
        User actor = viewer();
        if (!manager(actor)) throw new BizException(403, "Management access is required.");
        return company(actor);
    }

    public static String owner(String pseudo, String first, String last, String login) {
        String name = (Objects.toString(first, "") + " " + Objects.toString(last, "")).trim();
        return pseudo == null || pseudo.isEmpty() ? (name.isEmpty() ? login : name) : pseudo.trim();
    }

    @Transactional(readOnly = true)
    public TargetSettings settings() throws BizException {
        return load(managementCompany());
    }

    @Transactional(readOnly = true)
    public List<Agent> salesAgents(String company) {
        List<Agent> agents = new ArrayList<>();
        List<Object[]> roster = em.createQuery(
            "SELECT U.roleType, U.pseudoName, U.firstName, U.lastName, U.loginId FROM User U "
            + "WHERE U.superadminId = :company AND U.status <> :removed ORDER BY U.firstName, U.lastName", Object[].class)
            .setParameter("company", company).setParameter("removed", Status.REMOVED.name()).getResultList();
        Set<String> seen = new HashSet<>(List.of("Romeyourway Web", "Nauti Amigo Web", "Rome Your Way", "Nauti Amigo"));
        for (Object[] u : roster) {
            String role = String.valueOf(u[0]).replaceAll("[_\\s]+", " ").trim();
            if (!"SALE EXECUTIVE".equalsIgnoreCase(role)) continue;
            String key = owner((String)u[1], (String)u[2], (String)u[3], (String)u[4]);
            if (key == null || key.isBlank() || !seen.add(key)) continue;
            agents.add(new Agent(key, (Objects.toString(u[2], "") + " " + Objects.toString(u[3], "")).trim()));
        }
        return agents;
    }

    @Transactional(readOnly = true)
    public TargetSettings load(String company) {
        TargetSettings result = new TargetSettings();
        result.agents.addAll(salesAgents(company));
        for (AppConfig entry : appConfigDao.findBySuperadminId(company)) {
            String value = entry.getConfigValue();
            try {
                switch (entry.getConfigKey()) {
                    case "defaultTargets": result.defaultTargets = mapper.readValue(value, Amounts.class); break;
                    case "teamTargets": result.teamTargets = mapper.readValue(value, Amounts.class); break;
                    case "weekOffDay": result.weekOffDay = Integer.parseInt(value); break;
                    default: break;
                }
            } catch (java.io.IOException | NumberFormatException e) {
                throw new IllegalStateException("Invalid target configuration", e);
            }
        }
        for (AgentTargets target : agentTargetsDao.findBySuperadminId(company)) {
            Row row = new Row();
            row.agentPseudo = target.getAgentPseudo();
            row.month = target.getMonth();
            row.amounts = new Amounts(target.getDaily(), target.getWeekly(),
                    target.getBiweekly(), target.getMonthly());
            result.rows.add(row);
        }
        return result;
    }

    private void put(String company, String key, Object value) throws java.io.IOException {
        Optional<AppConfig> existing = appConfigDao.findByKey(company, key);
        if (value == null) {
            existing.ifPresent(appConfigDao::delete);
            return;
        }
        AppConfig config = existing.orElseGet(AppConfig::new);
        config.setSuperadminId(company);
        config.setConfigKey(key);
        config.setConfigValue(mapper.writeValueAsString(value));
        if (existing.isPresent()) appConfigDao.update(config);
        else appConfigDao.persist(config);
    }

    private void validate(Amounts amounts) throws BizException {
        if (amounts == null || !amounts.valid()) throw new BizException(400, "Enter all four non-negative target amounts.");
    }

    @Transactional(rollbackFor = Exception.class)
    public TargetSettings saveConfig(Change input) throws Exception {
        String company = managementCompany();
        if ("defaults".equals(input.section)) {
            validate(input.amounts);
            if (input.weekOffDay == null || input.weekOffDay < 0 || input.weekOffDay > 6)
                throw new BizException(400, "Select a valid weekly off day.");
            put(company, "weekOffDay", input.weekOffDay);
            put(company, "defaultTargets", input.amounts);
        } else if ("team".equals(input.section)) {
            if (input.amounts != null) validate(input.amounts);
            put(company, "teamTargets", input.amounts);
        } else throw new BizException(400, "Invalid settings section.");
        return load(company);
    }

    @Transactional(rollbackFor = Exception.class)
    public TargetSettings changeOverride(Change input, boolean delete) throws BizException {
        String company = managementCompany();
        if (input.month == null || !input.month.matches("default|[0-9]{4}-(0[1-9]|1[0-2])")
                || input.agentPseudo == null || input.agentPseudo.isBlank() || input.agentPseudo.length() > 128)
            throw new BizException(400, "Select a valid agent and month.");
        Optional<AgentTargets> existing = agentTargetsDao.findByAgentAndMonth(company, input.agentPseudo, input.month);
        if (delete) {
            existing.ifPresent(agentTargetsDao::delete);
        } else {
            validate(input.amounts);
            if (!"*".equals(input.agentPseudo) && load(company).agents.stream().noneMatch(a -> a.pseudo.equals(input.agentPseudo)))
                throw new BizException(400, "Select an eligible sales executive.");
            AgentTargets target = existing.orElseGet(AgentTargets::new);
            target.setSuperadminId(company);
            target.setAgentPseudo(input.agentPseudo);
            target.setMonth(input.month);
            target.setDaily(input.amounts.daily.intValue());
            target.setWeekly(input.amounts.weekly.intValue());
            target.setBiweekly(input.amounts.biweekly.intValue());
            target.setMonthly(input.amounts.monthly.intValue());
            if (existing.isPresent()) agentTargetsDao.update(target);
            else agentTargetsDao.persist(target);
        }
        return load(company);
    }
}
