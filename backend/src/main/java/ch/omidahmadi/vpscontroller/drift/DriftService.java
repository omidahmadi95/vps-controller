package ch.omidahmadi.vpscontroller.drift;

import ch.omidahmadi.vpscontroller.container.ContainerService;
import ch.omidahmadi.vpscontroller.container.ContainerState;
import ch.omidahmadi.vpscontroller.container.ContainerView;
import ch.omidahmadi.vpscontroller.system.MetricsUnavailableException;
import ch.omidahmadi.vpscontroller.system.PrometheusClient;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeSet;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Collects the three sources and applies {@link DriftRules}. Docker unreachable fails the whole answer (via the
 * container 503): without the actual state, every expected container would read as missing. The alert rule is
 * optional — unreadable or not configured, its column is unknown and no rule finding is produced.
 */
@Service
public class DriftService {

    public enum RuleSource { OK, UNAVAILABLE, NOT_CONFIGURED }

    public record Item(String container, String agent, String agentName, Expectation inventory, Expectation rule,
                       ContainerState state, String stateLabel, Verdict verdict, String label) {
    }

    public record DriftReport(Instant checkedAt, Instant inventoryGeneratedAt, RuleSource ruleSource, List<Item> items) {
    }

    private final InventoryReader inventory;
    private final ContainerService containers;
    private final PrometheusClient prometheus;
    private final String activeMetric;
    private final String pausedMetric;
    private final Clock clock;

    public DriftService(InventoryReader inventory, ContainerService containers, PrometheusClient prometheus,
                        @Value("${vps.drift.rule-active-metric:}") String activeMetric,
                        @Value("${vps.drift.rule-paused-metric:}") String pausedMetric, Clock clock) {
        this.inventory = inventory;
        this.containers = containers;
        this.prometheus = prometheus;
        this.activeMetric = activeMetric;
        this.pausedMetric = pausedMetric;
        this.clock = clock;
    }

    public DriftReport drift() {
        Instant now = clock.instant();
        Inventory inv = inventory.read();
        Map<String, ContainerView> actual = new HashMap<>();
        for (ContainerView v : containers.containers()) {
            actual.put(v.name(), v);
        }
        RuleSource source = RuleSource.NOT_CONFIGURED;
        Map<String, Expectation> rule = null;
        if (!activeMetric.isBlank() && prometheus.configured()) {
            try {
                rule = rule(Instant.ofEpochSecond(now.getEpochSecond()));
                source = RuleSource.OK;
            } catch (MetricsUnavailableException e) {
                source = RuleSource.UNAVAILABLE;
            }
        }
        TreeSet<String> names = new TreeSet<>(inv.byContainer().keySet());
        if (rule != null) {
            names.addAll(rule.keySet());
        }
        Map<String, Expectation> ruleMap = rule;
        List<Item> items = names.stream().map(name -> {
            Inventory.Agent agent = inv.byContainer().get(name);
            Expectation i = agent == null ? Expectation.NONE : agent.enabled() ? Expectation.ACTIVE : Expectation.PAUSED;
            Expectation r = ruleMap == null ? null : ruleMap.getOrDefault(name, Expectation.NONE);
            ContainerView v = actual.get(name);
            Verdict verdict = DriftRules.classify(i, r, v == null ? null : v.state());
            return new Item(name, agent == null ? null : agent.key(), agent == null ? null : agent.name(), i, r,
                    v == null ? null : v.state(), v == null ? "Nicht vorhanden" : v.label(), verdict, verdict.label());
        }).sorted(Comparator.comparing((Item it) -> it.verdict().ordinal()).thenComparing(Item::container)).toList();
        return new DriftReport(now, inv.generatedAt(), source, items);
    }

    private Map<String, Expectation> rule(Instant at) {
        String query = expected(activeMetric, "active") + (pausedMetric.isBlank() ? "" : " or " + expected(pausedMetric, "paused"));
        Map<String, Expectation> rule = new HashMap<>();
        prometheus.querySnapshot(query, at).forEach((field, value) -> {
            String[] parts = field.split("\\|", 2);
            if (parts.length == 2 && !parts[1].isBlank()) {
                // a container listed both ways is contradictory; active wins because it is the one that alarms
                rule.merge(parts[1], "active".equals(parts[0]) ? Expectation.ACTIVE : Expectation.PAUSED,
                        (a, b) -> a == Expectation.ACTIVE || b == Expectation.ACTIVE ? Expectation.ACTIVE : a);
            }
        });
        return rule;
    }

    /** The metric names are operator config (no host vocabulary in the repo); only these two are ever queried. */
    static String expected(String metric, String kind) {
        if (!metric.matches("[a-zA-Z_:][a-zA-Z0-9_:]*")) {
            throw new IllegalStateException("Ungültiger Metrikname für die Alarmregel");
        }
        return "label_replace(" + metric + ", \"host_field\", \"" + kind + "|$1\", \"name\", \"(.+)\")";
    }
}
