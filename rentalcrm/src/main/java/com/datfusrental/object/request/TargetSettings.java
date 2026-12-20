package com.datfusrental.object.request;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.LinkedHashMap;

public class TargetSettings {
    public int weekOffDay;
    public Amounts defaultTargets = new Amounts(12000, 72000, 144000, 288000);
    public Amounts teamTargets;
    public final List<Agent> agents = new ArrayList<>();
    public final List<Row> rows = new ArrayList<>();

    public static class Agent {
        public String pseudo;
        public String name;
        public Agent(String pseudo, String name) {
            this.pseudo = pseudo;
            this.name = name.isBlank() ? pseudo : name;
        }
    }

    public static class Amounts {
        public Long daily, weekly, biweekly, monthly;
        public Amounts() {}
        public Amounts(long daily, long weekly, long biweekly, long monthly) {
            this.daily = daily;
            this.weekly = weekly;
            this.biweekly = biweekly;
            this.monthly = monthly;
        }
        public boolean valid() {
            for (Long value : new Long[]{daily, weekly, biweekly, monthly}) {
                if (value == null || value < 0 || value > Integer.MAX_VALUE) return false;
            }
            return true;
        }
        void add(Amounts amounts) {
            daily += amounts.daily;
            weekly += amounts.weekly;
            biweekly += amounts.biweekly;
            monthly += amounts.monthly;
        }
    }

    public static class Row {
        public String agentPseudo, month;
        public Amounts amounts;
    }

    public static class Change extends Row {
        public String section;
        public Integer weekOffDay;
    }

    // A null owner requests the team total. Manual targets never override personal cards.
    public Amounts resolve(String owner, String month) {
        if (owner == null && teamTargets != null) return teamTargets;
        Map<String, Amounts> base = new LinkedHashMap<>(), specific = new LinkedHashMap<>();
        for (Row row : rows) {
            if (month.equals(row.month)) specific.put(row.agentPseudo, row.amounts);
            else if ("default".equals(row.month)) base.put(row.agentPseudo, row.amounts);
        }
        Amounts total = new Amounts(0, 0, 0, 0);
        for (Agent agent : agents) {
            if (owner != null && !owner.equals(agent.pseudo)) continue;
            Amounts amounts = specific.get(agent.pseudo);
            if (amounts == null) amounts = base.get(agent.pseudo);
            if (amounts == null) amounts = specific.get("*");
            if (amounts == null) amounts = base.getOrDefault("*", defaultTargets);
            total.add(amounts);
        }
        return total;
    }
}
