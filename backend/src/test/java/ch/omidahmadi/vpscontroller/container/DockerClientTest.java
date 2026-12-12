package ch.omidahmadi.vpscontroller.container;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.io.IOException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class DockerClientTest {

    private MockRestServiceServer server;
    private DockerClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl("http://docker");
        server = MockRestServiceServer.bindTo(builder).build();
        client = new DockerClient(builder.build());
    }

    @Test
    void readsContainersAndIgnoresUnknownFields() {
        server.expect(requestTo("http://docker/containers/json?all=true")).andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        [{"Id":"a1","Names":["/caddy"],"Image":"caddy:latest","State":"running",
                          "Status":"Up 4 days (healthy)","Ports":[],"Labels":{}}]
                        """, MediaType.APPLICATION_JSON));

        assertThat(client.listContainers())
                .singleElement()
                .satisfies(c -> {
                    assertThat(c.names()).containsExactly("/caddy");
                    assertThat(c.state()).isEqualTo("running");
                });
        server.verify();
    }

    @Test
    void serverErrorMeansUnreachable() {
        server.expect(requestTo("http://docker/containers/json?all=true")).andRespond(withServerError());
        assertThatThrownBy(client::listContainers).isInstanceOf(SourceUnreachableException.class);
    }

    @Test
    void connectionFailureMeansUnreachable() {
        server.expect(requestTo("http://docker/containers/json?all=true")).andRespond(withException(new IOException("Connection refused")));
        assertThatThrownBy(client::listContainers).isInstanceOf(SourceUnreachableException.class);
    }

    @Test
    void brokenJsonMeansUnreachable() {
        server.expect(requestTo("http://docker/containers/json?all=true"))
                .andRespond(withSuccess("<html>proxy error</html>", MediaType.APPLICATION_JSON));
        assertThatThrownBy(client::listContainers).isInstanceOf(SourceUnreachableException.class);
    }

    @Test
    void readsDiskUsageAndRefusalIsUnreachable() {
        server.expect(requestTo("http://docker/system/df")).andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("""
                        {"LayersSize":1,"Images":[{"Id":"sha256:a","RepoTags":["x:1"],"Size":10,"SharedSize":4,"Containers":1,"Labels":{}}],
                         "Volumes":[{"Name":"v","UsageData":{"Size":7,"RefCount":0}}],
                         "ImageUsage":{"TotalCount":1,"ActiveCount":1,"TotalSize":10,"Reclaimable":0,"Items":[]}}
                        """, MediaType.APPLICATION_JSON));
        server.expect(requestTo("http://docker/system/df"))
                .andRespond(org.springframework.test.web.client.response.MockRestResponseCreators.withStatus(org.springframework.http.HttpStatus.FORBIDDEN));

        DockerDiskUsage df = client.diskUsage();
        assertThat(df.images().getFirst().sharedSize()).isEqualTo(4);
        assertThat(df.volumes().getFirst().usageData().refCount()).isZero();
        assertThat(df.imageUsage().totalSize()).isEqualTo(10);
        assertThat(df.buildCacheUsage()).isNull();
        org.assertj.core.api.Assertions.assertThatThrownBy(client::diskUsage).isInstanceOf(SourceUnreachableException.class);
        server.verify();
    }
}
