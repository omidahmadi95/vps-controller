package ch.omidahmadi.vpscontroller.system;

import java.time.Instant;

/**
 * One alert Prometheus is currently firing. {@code critical} separates the two severities the rules use;
 * everything that is not labelled critical is treated as a warning, never silently dropped.
 *
 * <p>{@code target} is the {@code name} label the rules set for what the alert is about — the container name
 * for {@code AgentContainerDown}, null for alerts that watch no single object. Carried through instead of
 * parsed out of the summary text.
 */
public record PrometheusAlert(String name, String summary, Instant activeAt, boolean critical, String target) {

    /** Alerts that watch no single object carry no target. */
    public PrometheusAlert(String name, String summary, Instant activeAt, boolean critical) {
        this(name, summary, activeAt, critical, null);
    }
}
