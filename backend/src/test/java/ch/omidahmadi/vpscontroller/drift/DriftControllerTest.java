package ch.omidahmadi.vpscontroller.drift;

import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ch.omidahmadi.vpscontroller.container.ContainerState;
import ch.omidahmadi.vpscontroller.container.SourceUnreachableException;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(DriftController.class)
class DriftControllerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    DriftService service;

    @Test
    void serialisesTheContract() throws Exception {
        Instant now = Instant.parse("2026-11-30T12:00:00Z");
        given(service.drift()).willReturn(new DriftService.DriftReport(now, now, DriftService.RuleSource.OK, List.of(
                new DriftService.Item("agent-billing", "billing", "Billing Bot", Expectation.ACTIVE, null,
                        ContainerState.STOPPED, "Gestoppt", Verdict.MISSING, Verdict.MISSING.label()))));

        mvc.perform(get("/api/drift")).andExpect(status().isOk())
                .andExpect(jsonPath("$.ruleSource").value("OK"))
                .andExpect(jsonPath("$.items[0].verdict").value("MISSING"))
                .andExpect(jsonPath("$.items[0].label").value("Soll laufen, läuft nicht"))
                .andExpect(jsonPath("$.items[0].rule").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.items[0].inventory").value("ACTIVE"));
    }

    @Test
    void missingInventoryIs503NotAnEmptyList() throws Exception {
        given(service.drift()).willThrow(new InventoryUnavailableException("Kein Inventar eingerichtet", null));
        mvc.perform(get("/api/drift")).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.detail").value("Kein Inventar eingerichtet."));
    }

    @Test
    void unreachableDockerIs503() throws Exception {
        given(service.drift()).willThrow(new SourceUnreachableException("Docker-Quelle nicht erreichbar", null));
        mvc.perform(get("/api/drift")).andExpect(status().isServiceUnavailable());
    }
}