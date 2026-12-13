package ch.omidahmadi.vpscontroller.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withBadRequest;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.hamcrest.Matchers.startsWith;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class PrometheusClientTest {

    private static final Instant START = Instant.parse("2026-11-29T12:00:00Z");
    private static final Instant END = Instant.parse("2026-11-30T12:00:00Z");
    private static final Duration STEP = Duration.ofMinutes(5);

    private MockRestServiceServer server;
    private PrometheusClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://prom");
        server = MockRestServiceServer.bindTo(builder).build();
        client = new PrometheusClient(builder.build());
    }

    @Test
    void sendsAnEncodedRangeQueryAndReadsTheMatrix() {
        server.expect(requestTo(startsWith("http://prom/api/v1/query_range?")))
                .andExpect(method(HttpMethod.GET))
                .andExpect(queryParam("query", "node_load1%7Bjob%3D%22x%22%7D%20and%20up%20%3D%3D%201"))
                .andExpect(queryParam("start", String.valueOf(START.getEpochSecond())))
                .andExpect(queryParam("end", String.valueOf(END.getEpochSecond())))
                .andExpect(queryParam("step", "300"))
                .andRespond(withSuccess("""
                        {"status":"success","data":{"resultType":"matrix","result":[
                          {"metric":{"instance":"node-a:9100"},"values":[[1796472000,"0.5"],[1796472300.5,"1.25"]]}]}}
                        """, MediaType.APPLICATION_JSON));

        List<List<List<Number>>> series = client.queryRange("node_load1{job=\"x\"} and up == 1", START, END, STEP);

        assertThat(series).singleElement().isEqualTo(List.of(List.of(1796472000L, 0.5), List.of(1796472300L, 1.25)));
        server.verify();
    }

    @Test
    void dropsNonFinitePointsAsGaps() {
        server.expect(requestTo(startsWith("http://prom/api/v1/query_range?")))
                .andRespond(withSuccess("""
                        {"status":"success","data":{"resultType":"matrix","result":[
                          {"metric":{},"values":[[1796472000,"NaN"],[1796472300,"+Inf"],[1796472600,"3"]]}]}}
                        """, MediaType.APPLICATION_JSON));

        assertThat(client.queryRange("q", START, END, STEP)).singleElement().isEqualTo(List.of(List.of(1796472600L, 3.0)));
    }

    @Test
    void emptyResultIsNoSeries() {
        server.expect(requestTo(startsWith("http://prom/api/v1/query_range?")))
                .andRespond(withSuccess("""
                        {"status":"success","data":{"resultType":"matrix","result":[]}}
                        """, MediaType.APPLICATION_JSON));

        assertThat(client.queryRange("q", START, END, STEP)).isEmpty();
    }

    @Test
    void queryErrorMeansUnavailable() {
        server.expect(requestTo(startsWith("http://prom/"))).andRespond(withBadRequest()
                .body("{\"status\":\"error\",\"error\":\"parse error\"}").contentType(MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> client.queryRange("q", START, END, STEP)).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void serverErrorMeansUnavailable() {
        server.expect(requestTo(startsWith("http://prom/"))).andRespond(withServerError());
        assertThatThrownBy(() -> client.queryRange("q", START, END, STEP)).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void connectionFailureMeansUnavailable() {
        server.expect(requestTo(startsWith("http://prom/"))).andRespond(withException(new IOException("Connection refused")));
        assertThatThrownBy(() -> client.queryRange("q", START, END, STEP)).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void brokenOrUnexpectedBodyMeansUnavailable() {
        server.expect(requestTo(startsWith("http://prom/")))
                .andRespond(withSuccess("<html>proxy error</html>", MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> client.queryRange("q", START, END, STEP)).isInstanceOf(MetricsUnavailableException.class);

        server.reset();
        server.expect(requestTo(startsWith("http://prom/")))
                .andRespond(withSuccess("{\"status\":\"success\",\"data\":{\"resultType\":\"vector\",\"result\":[]}}",
                        MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> client.queryRange("q", START, END, STEP)).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void unreadablePointMeansUnavailable() {
        server.expect(requestTo(startsWith("http://prom/")))
                .andRespond(withSuccess("""
                        {"status":"success","data":{"resultType":"matrix","result":[{"metric":{},"values":[["x","oops"]]}]}}
                        """, MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> client.queryRange("q", START, END, STEP)).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void unconfiguredSourceMeansUnavailable() {
        assertThatThrownBy(() -> new PrometheusClient(null).queryRange("q", START, END, STEP))
                .isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void readsSnapshotWithMissingAmbiguousNonFiniteAndStaleValuesUnknown() {
        server.expect(requestTo(startsWith("http://prom/api/v1/query?")))
                .andExpect(method(HttpMethod.GET))
                .andExpect(queryParam("query", "q"))
                .andExpect(queryParam("time", String.valueOf(END.getEpochSecond())))
                .andRespond(withSuccess("""
                        {"status":"success","data":{"resultType":"vector","result":[
                          {"metric":{"host_field":"cpuCores"},"value":[1796040000,"2"]},
                          {"metric":{"host_field":"swapTotalBytes"},"value":[1796040000,"0"]},
                          {"metric":{"host_field":"load5"},"value":[1796040000,"NaN"]},
                          {"metric":{"host_field":"load15"},"value":[1796040000,"+Inf"]},
                          {"metric":{"host_field":"memoryTotalBytes"},"value":[1796040000,"10"]},
                          {"metric":{"host_field":"memoryTotalBytes"},"value":[1796040000,"20"]},
                          {"metric":{"host_field":"uptimeSeconds"},"value":[1796039900,"100"]}
                        ]}}""", MediaType.APPLICATION_JSON));
        var values = client.querySnapshot("q", END);
        assertThat(values.get("cpuCores")).isEqualTo(2.0);
        assertThat(values.get("swapTotalBytes")).isZero();
        assertThat(values.get("load5")).isNull();
        assertThat(values.get("load15")).isNull();
        assertThat(values.get("memoryTotalBytes")).isNull();
        assertThat(values.get("uptimeSeconds")).isNull();
        assertThat(values.get("diskTotalBytes")).isNull();
        server.verify();
    }

    @Test
    void emptySnapshotStaysUnknown() {
        server.expect(requestTo(startsWith("http://prom/api/v1/query?")))
                .andRespond(withSuccess("""
                        {"status":"success","data":{"resultType":"vector","result":[]}}
                        """, MediaType.APPLICATION_JSON));
        assertThat(client.querySnapshot("q", END)).isEmpty();
    }

    @Test
    void snapshotFailuresAreUnavailableNotAnEmptySnapshot() {
        assertThatThrownBy(() -> new PrometheusClient(null).querySnapshot("q", END))
                .isInstanceOf(MetricsUnavailableException.class);
        for (String body : List.of("{bad", "{}",
                "{\"status\":\"success\",\"data\":{\"resultType\":\"matrix\",\"result\":[]}}",
                "{\"status\":\"success\",\"data\":{\"resultType\":\"vector\",\"result\":[{\"metric\":{},\"value\":[]}]}}")) {
            server.reset();
            server.expect(requestTo(startsWith("http://prom/")))
                    .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
            assertThatThrownBy(() -> client.querySnapshot("q", END)).isInstanceOf(MetricsUnavailableException.class);
        }
        server.reset();
        server.expect(requestTo(startsWith("http://prom/"))).andRespond(withServerError());
        assertThatThrownBy(() -> client.querySnapshot("q", END)).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void readsFiringAlertsAndSkipsPendingOnes() {
        // A pending alert has not held for its rule duration; showing it would raise an alarm the server has not.
        server.expect(requestTo(startsWith("http://prom/api/v1/alerts"))).andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {"status":"success","data":{"alerts":[
                          {"labels":{"alertname":"HostDiskHigh","severity":"warning","mountpoint":"/"},
                           "annotations":{"summary":"Platte über 85 % belegt."},
                           "state":"firing","activeAt":"2026-12-11T21:40:00.123Z"},
                          {"labels":{"alertname":"AgentContainerDown","severity":"critical","name":"agent-reporting"},
                           "annotations":{"description":"Container weg."},
                           "state":"firing","activeAt":"2026-12-11T20:39:31Z"},
                          {"labels":{"alertname":"NochNicht","severity":"critical"},
                           "annotations":{"summary":"zu früh"},
                           "state":"pending","activeAt":"2026-12-12T07:00:00Z"}
                        ]}}""", MediaType.APPLICATION_JSON));

        List<PrometheusAlert> alerts = client.alerts();

        assertThat(alerts).hasSize(2);
        // oldest first, so the log reads in the order things broke
        assertThat(alerts.get(0).name()).isEqualTo("AgentContainerDown");
        assertThat(alerts.get(0).critical()).isTrue();
        assertThat(alerts.get(0).summary()).isEqualTo("Container weg.");
        assertThat(alerts.get(0).target()).isEqualTo("agent-reporting");
        assertThat(alerts.get(1).name()).isEqualTo("HostDiskHigh");
        assertThat(alerts.get(1).critical()).isFalse();
        // no name label: the alert watches no single object, and guessing one would be wrong
        assertThat(alerts.get(1).target()).isNull();
        assertThat(alerts.get(1).activeAt()).isEqualTo(Instant.parse("2026-12-11T21:40:00.123Z"));
        assertThat(alerts.get(1).mountpoint()).isEqualTo("/");
        assertThat(alerts.get(0).mountpoint()).isNull();
    }

    @Test
    void anAlertSurvivesMissingLabelsAnnotationsAndTimestamp() {
        server.expect(requestTo(startsWith("http://prom/api/v1/alerts"))).andRespond(withSuccess("""
                {"status":"success","data":{"alerts":[
                  {"state":"firing"},
                  {"labels":{"alertname":"Krumm"},"annotations":{},"state":"firing","activeAt":"keine-zeit"}
                ]}}""", MediaType.APPLICATION_JSON));

        List<PrometheusAlert> alerts = client.alerts();

        assertThat(alerts).hasSize(2);
        assertThat(alerts).allSatisfy(a -> {
            assertThat(a.name()).isNotBlank();
            assertThat(a.activeAt()).isNull();
            assertThat(a.summary()).isNull();
        });
    }

    @Test
    void unreachablePrometheusFailsLoudlyOnAlerts() {
        server.expect(requestTo(startsWith("http://prom/api/v1/alerts")))
                .andRespond(withException(new IOException("connection refused")));

        assertThatThrownBy(client::alerts).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void notConfiguredClientIsNotMistakenForQuiet() {
        assertThat(new PrometheusClient(null).configured()).isFalse();
        assertThatThrownBy(() -> new PrometheusClient(null).alerts())
                .isInstanceOf(MetricsUnavailableException.class);
    }
}