package ch.omidahmadi.vpscontroller;

import ch.omidahmadi.vpscontroller.container.DockerClient;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
class DockerConfig {

    @Bean
    DockerClient dockerClient(@Value("${vps.docker.base-url}") String baseUrl,
                              @Value("${vps.docker.timeout:3s}") Duration timeout,
                              @Value("${vps.docker.disk-timeout:30s}") Duration diskTimeout) {
        return new DockerClient(client(baseUrl, timeout, timeout), client(baseUrl, timeout, diskTimeout));
    }

    private static RestClient client(String baseUrl, Duration connect, Duration read) {
        HttpClient http = HttpClient.newBuilder().connectTimeout(connect).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(read);
        // Boot 4 ships the RestClient.Builder auto-config in a separate starter; the plain builder is enough here.
        return RestClient.builder().baseUrl(baseUrl).requestFactory(factory).build();
    }
}