package ch.omidahmadi.vpscontroller.system;

import java.time.Instant;

/**
 * One alert Prometheus is currently firing. {@code critical} separates the two severities the rules use;
 * everything that is not labelled critical is treated as a warning, never silently dropped.
 */
public record PrometheusAlert(String name, String summary, Instant activeAt, boolean critical) {
}
