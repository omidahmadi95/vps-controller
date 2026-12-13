package ch.omidahmadi.vpscontroller.system;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Read-only queries against the Prometheus HTTP API. A {@code null} client means "not configured". */
public class PrometheusClient {

    record Response(String status, Data data) {
    }

    record Data(String resultType, List<Result> result) {
    }

    record Result(Map<String, String> metric, List<List<Object>> values, List<Object> value) {
    }

    record AlertsResponse(String status, AlertsData data) {
    }

    record AlertsData(List<RawAlert> alerts) {
    }

    record RawAlert(Map<String, String> labels, Map<String, String> annotations, String state, String activeAt) {
    }

    private final RestClient rest;

    public PrometheusClient(RestClient rest) {
        this.rest = rest;
    }

    /** Whether a Prometheus URL is configured at all; callers report "not configured" instead of an error. */
    public boolean configured() {
        return rest != null;
    }

    /**
     * The alerts Prometheus is firing right now, newest last. Pending alerts are left out: their condition
     * has not held for the rule's duration yet, so showing them would raise alarms the server has not raised.
     */
    public List<PrometheusAlert> alerts() {
        if (rest == null) {
            throw new MetricsUnavailableException("Prometheus ist nicht eingerichtet", null);
        }
        AlertsResponse body;
        try {
            body = rest.get().uri("/api/v1/alerts").retrieve().body(AlertsResponse.class);
        } catch (RestClientException e) {
            throw new MetricsUnavailableException("Prometheus nicht erreichbar: " + e.getMessage(), e);
        }
        if (body == null || !"success".equals(body.status()) || body.data() == null || body.data().alerts() == null) {
            throw new MetricsUnavailableException("Prometheus hat keine gültige Alarmliste geliefert", null);
        }
        List<PrometheusAlert> alerts = new ArrayList<>();
        for (RawAlert a : body.data().alerts()) {
            if (!"firing".equals(a.state())) {
                continue;
            }
            Map<String, String> labels = a.labels() == null ? Map.of() : a.labels();
            Map<String, String> notes = a.annotations() == null ? Map.of() : a.annotations();
            String name = labels.getOrDefault("alertname", "Unbenannter Alarm");
            String summary = notes.get("summary");
            if (summary == null || summary.isBlank()) {
                summary = notes.get("description");
            }
            String target = labels.get("name");
            alerts.add(new PrometheusAlert(name, summary == null || summary.isBlank() ? null : summary.strip(),
                    parseInstant(a.activeAt()), "critical".equals(labels.get("severity")),
                    target == null || target.isBlank() ? null : target, blankToNull(labels.get("mountpoint"))));
        }
        alerts.sort(Comparator.comparing(PrometheusAlert::activeAt, Comparator.nullsLast(Comparator.naturalOrder())));
        return alerts;
    }

    /** An unparsable timestamp becomes null: the alert still shows, only its age is unknown. */
    private static Instant parseInstant(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return OffsetDateTime.parse(raw).toInstant();
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    /** Grouped host fields; absent, ambiguous, stale and non-finite readings stay unknown. */
    public Map<String, Double> querySnapshot(String query, Instant at) {
        if (rest == null) {
            throw new MetricsUnavailableException("Prometheus ist nicht eingerichtet", null);
        }
        Response body;
        try {
            body = rest.get().uri("/api/v1/query?query={q}&time={t}", query, at.getEpochSecond())
                    .retrieve().body(Response.class);
        } catch (RestClientException e) {
            throw new MetricsUnavailableException("Prometheus nicht erreichbar: " + e.getMessage(), e);
        }
        if (body == null || !"success".equals(body.status()) || body.data() == null
                || !"vector".equals(body.data().resultType()) || body.data().result() == null) {
            throw new MetricsUnavailableException("Prometheus hat keinen gültigen Host-Snapshot geliefert", null);
        }
        try {
            Map<String, Double> fields = new HashMap<>();
            var seen = new HashSet<String>();
            for (Result r : body.data().result()) {
                double timestamp = ((Number) r.value().get(0)).doubleValue();
                String raw = String.valueOf(r.value().get(1));
                double value = raw.endsWith("Inf") ? Double.NaN : Double.parseDouble(raw);
                String field = r.metric().get("host_field");
                boolean unique = seen.add(field);
                if (field != null && unique && Double.isFinite(value) && Double.isFinite(timestamp)
                        && timestamp <= at.getEpochSecond() && timestamp > at.getEpochSecond() - 60) {
                    fields.put(field, value);
                } else {
                    fields.remove(field);
                }
            }
            return fields;
        } catch (RuntimeException e) {
            throw new MetricsUnavailableException("Prometheus hat einen unlesbaren Host-Snapshot geliefert", e);
        }
    }

    /** One list of {@code [unixSeconds, value]} points per returned series; non-finite values become gaps. */
    public List<List<List<Number>>> queryRange(String query, Instant start, Instant end, Duration step) {
        if (rest == null) {
            throw new MetricsUnavailableException("Prometheus ist nicht eingerichtet", null);
        }
        Response body;
        try {
            // Template variables are strictly encoded, so braces and quotes in PromQL survive the URI builder.
            body = rest.get()
                    .uri("/api/v1/query_range?query={q}&start={s}&end={e}&step={st}",
                            query, start.getEpochSecond(), end.getEpochSecond(), step.toSeconds())
                    .retrieve().body(Response.class);
        } catch (RestClientException e) {
            // Covers connection refused, timeouts, HTTP 4xx/5xx (PromQL errors) and unreadable JSON.
            throw new MetricsUnavailableException("Prometheus nicht erreichbar: " + e.getMessage(), e);
        }
        if (body == null || !"success".equals(body.status()) || body.data() == null
                || !"matrix".equals(body.data().resultType()) || body.data().result() == null) {
            throw new MetricsUnavailableException("Prometheus hat keine gültige Zeitreihe geliefert", null);
        }
        try {
            List<List<List<Number>>> series = new ArrayList<>();
            for (Result r : body.data().result()) {
                List<List<Number>> points = new ArrayList<>();
                for (List<Object> v : r.values()) {
                    String raw = String.valueOf(v.get(1));
                    // Prometheus writes "+Inf"/"-Inf", which Java does not parse; NaN parses and is filtered below.
                    double value = raw.endsWith("Inf") ? Double.NaN : Double.parseDouble(raw);
                    if (Double.isFinite(value)) {
                        points.add(List.of(((Number) v.get(0)).longValue(), value));
                    }
                }
                series.add(points);
            }
            return series;
        } catch (RuntimeException e) {
            throw new MetricsUnavailableException("Prometheus hat eine unlesbare Zeitreihe geliefert", e);
        }
    }
}