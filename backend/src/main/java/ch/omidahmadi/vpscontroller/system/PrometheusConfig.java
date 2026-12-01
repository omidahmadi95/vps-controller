package ch.omidahmadi.vpscontroller.system;

import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
class PrometheusConfig {

    /** Optional source: without a URL the System tab answers 503 and nothing else is affected. */
    @Bean
    PrometheusClient prometheusClient(@Value("${vps.prometheus.base-url:}") String baseUrl,
                                      @Value("${vps.prometheus.timeout:3s}") Duration timeout) {
        if (baseUrl.isBlank()) {
            return new PrometheusClient(null);
        }
        HttpClient http = HttpClient.newBuilder().connectTimeout(timeout).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(timeout);
        return new PrometheusClient(RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build());
    }
}
