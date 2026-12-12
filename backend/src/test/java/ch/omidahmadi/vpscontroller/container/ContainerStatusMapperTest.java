package ch.omidahmadi.vpscontroller.container;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class ContainerStatusMapperTest {

    private final ContainerStatusMapper mapper = new ContainerStatusMapper();

    @ParameterizedTest(name = "{0} / \"{1}\" -> {2}")
    @CsvSource(delimiter = '|', nullValues = "NULL", textBlock = """
            running    | Up 4 days (healthy)            | RUNNING
            running    | Up 4 days                      | RUNNING
            running    | Up 3 days (unhealthy)          | DEGRADED
            running    | Up 5 seconds (health: starting)| UNKNOWN
            restarting | Restarting (1) 3 seconds ago   | DEGRADED
            exited     | Exited (0) 2 hours ago         | STOPPED
            exited     | Exited (137) 5 minutes ago     | DEGRADED
            exited     | Exited (143) 1 hour ago        | STOPPED
            exited     | Exited (1) 1 hour ago          | DEGRADED
            exited     | Exited (-1) 1 minute ago       | DEGRADED
            exited     | Exited                         | UNKNOWN
            dead       | Dead                           | DEGRADED
            paused     | Up 2 hours (Paused)            | STOPPED
            created    | Created                        | STOPPED
            removing   | Removal In Progress            | UNKNOWN
            weird      | ?                              | UNKNOWN
            NULL       | NULL                           | UNKNOWN
            RUNNING    | Up 1 hour (healthy)            | RUNNING
            """)
    void mapsDockerStateToOneUnambiguousState(String state, String status, ContainerState expected) {
        ContainerView view = mapper.map(new DockerContainer("abc", List.of("/web"), "nginx", state, status, null));

        assertThat(view.state()).isEqualTo(expected);
        assertThat(view.label()).isEqualTo(expected.label());
    }

    @Test
    void onlyAProvenRunningContainerIsRunning() {
        for (String status : new String[] {"Up 1 hour (unhealthy)", "Up 1 s (health: starting)"}) {
            assertThat(mapper.map(new DockerContainer("x", List.of("/a"), "img", "running", status, null)).state())
                    .isNotEqualTo(ContainerState.RUNNING);
        }
    }

    @Test
    void nameDropsDockersLeadingSlashAndFallsBackToShortId() {
        assertThat(ContainerStatusMapper.displayName(List.of("/caddy"), "x")).isEqualTo("caddy");
        assertThat(ContainerStatusMapper.displayName(List.of(), "0123456789abcdef")).isEqualTo("0123456789ab");
        assertThat(ContainerStatusMapper.displayName(null, null)).isEqualTo("?");
    }

    @Test
    void readsTheComposeProjectFromTheLabel() {
        var c = new DockerContainer("1", List.of("/honcho-api-1"), "img", "running", "Up 1 day",
                Map.of("com.docker.compose.project", "honcho", "com.docker.compose.service", "api"));
        assertThat(mapper.map(c).stack()).isEqualTo("honcho");
    }

    @Test
    void hasNoStackWithoutTheLabel() {
        // Containers started by hand carry no Compose label; the name must not be guessed into a project.
        var plain = new DockerContainer("2", List.of("/manual"), "img", "running", "Up 1 day", Map.of());
        assertThat(mapper.map(plain).stack()).isNull();
        var none = new DockerContainer("3", List.of("/manual"), "img", "running", "Up 1 day", null);
        assertThat(mapper.map(none).stack()).isNull();
        var blank = new DockerContainer("4", List.of("/manual"), "img", "running", "Up 1 day",
                Map.of("com.docker.compose.project", "  "));
        assertThat(mapper.map(blank).stack()).isNull();
    }

    @Test
    void onlyAnExplicitCategoryLabelGroupsAContainer() {
        DockerContainer labelled = new DockerContainer("abc", List.of("/agent-1"), "img", "running", "Up 1 hour",
                Map.of("vps-controller.category", "agent"));
        DockerContainer guessed = new DockerContainer("def", List.of("/agent-2"), "img", "running", "Up 1 hour", null);
        DockerContainer nonsense = new DockerContainer("ghi", List.of("/x"), "img", "running", "Up 1 hour",
                Map.of("vps-controller.category", "whatever"));

        assertThat(mapper.map(labelled).category()).isEqualTo("agent");
        assertThat(mapper.map(guessed).category()).isNull();
        assertThat(mapper.map(nonsense).category()).isNull();
    }
}