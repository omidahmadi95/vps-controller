package ch.omidahmadi.vpscontroller.system;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Read-only range queries against the Prometheus HTTP API. A {@code null} client means "not configured". */
public class PrometheusClient {

    record Response(String status, Data data) {
    }

    record Data(String resultType, List<Result> result) {
    }

    record Result(Map<String, String> metric, List<List<Object>> values) {
    }

    private final RestClient rest;

    public PrometheusClient(RestClient rest) {
        this.rest = rest;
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
