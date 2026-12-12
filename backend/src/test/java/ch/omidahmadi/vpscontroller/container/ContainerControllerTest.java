package ch.omidahmadi.vpscontroller.container;

import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ContainerController.class)
class ContainerControllerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    ContainerService service;

    @MockitoBean
    DockerDiskService disk;

    @Test
    void listsContainersWithGermanLabels() throws Exception {
        given(service.containers()).willReturn(List.of(
                ContainerView.of("api", "app:1", ContainerState.DEGRADED, "Health-Check schlägt fehl", "billing")));

        mvc.perform(get("/api/containers"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.containers[0].name").value("api"))
                .andExpect(jsonPath("$.containers[0].state").value("DEGRADED"))
                .andExpect(jsonPath("$.containers[0].label").value("Gestört"))
                .andExpect(jsonPath("$.checkedAt").exists());
    }

    @Test
    void unreachableSourceIs503ProblemNotAnEmptyList() throws Exception {
        given(service.containers()).willThrow(new SourceUnreachableException("Docker-Quelle nicht erreichbar: refused", null));

        mvc.perform(get("/api/containers"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.title").value("Nicht erreichbar"))
                .andExpect(jsonPath("$.state").value("UNREACHABLE"))
                .andExpect(jsonPath("$.containers").doesNotExist());
    }

    @Test
    void dockerDiskSerialisesUnknownFiguresAsNull() throws Exception {
        given(disk.report()).willReturn(new DockerDiskService.DockerDiskReport(
                Instant.parse("2026-11-30T12:00:00Z"),
                List.of(new DockerDiskService.Kind("images", 3L, 2L, 900L, 300L), new DockerDiskService.Kind("buildCache", null, null, null, null)),
                List.of(new DockerDiskService.Item("billing:1", 500L, 0L)), List.of()));
        mvc.perform(get("/api/docker-disk"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kinds[0].reclaimableBytes").value(300))
                .andExpect(jsonPath("$.kinds[1].sizeBytes").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.images[0].users").value(0));
    }

    @Test
    void dockerDiskUnreadableIs503() throws Exception {
        given(disk.report()).willThrow(new SourceUnreachableException("Docker-Speicherbelegung nicht lesbar: 403", null));
        mvc.perform(get("/api/docker-disk"))
                .andExpect(status().isServiceUnavailable());
    }
}