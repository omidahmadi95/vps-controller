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
}
