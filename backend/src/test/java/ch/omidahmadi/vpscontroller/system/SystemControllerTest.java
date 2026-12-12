package ch.omidahmadi.vpscontroller.system;

import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(SystemController.class)
class SystemControllerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    SystemService service;

    @Test
    void serialisesTheContract() throws Exception {
        given(service.system()).willReturn(new SystemService.SystemReport(Instant.parse("2026-11-30T12:07:31Z"),
                new SystemService.Series(List.of(List.of(1796558400L, 17751031808.0)), List.of(), List.of(List.of(1796558400L, 12.5)),
                        List.of(List.of(1796558400L, 0.42)), List.of(List.of(1796558400L, 68.5)),
                        List.of(List.of(1796558400L, 7.7)))));

        mvc.perform(get("/api/system"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkedAt").value("2026-11-30T12:07:31Z"))
                .andExpect(jsonPath("$.series.diskFreeBytes[0][0]").value(1796558400L))
                .andExpect(jsonPath("$.series.diskFreeBytes[0][1]").value(17751031808.0))
                .andExpect(jsonPath("$.series.memoryAvailableBytes").isEmpty())
                .andExpect(jsonPath("$.series.cpuPercent[0][1]").value(12.5))
                .andExpect(jsonPath("$.series.load1[0][1]").value(0.42))
                .andExpect(jsonPath("$.series.swapUsedPercent[0][1]").value(68.5))
                .andExpect(jsonPath("$.series.cpuStealPercent[0][1]").value(7.7));
    }

    @Test
    void unavailableSourceIs503WithoutInternalDetails() throws Exception {
        given(service.system()).willThrow(new MetricsUnavailableException("http://10.0.0.9:9090 refused", null));

        mvc.perform(get("/api/system"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.title").value("Nicht erreichbar"))
                .andExpect(jsonPath("$.series").doesNotExist())
                .andExpect(content().string(not(containsString("10.0.0.9"))))
                .andExpect(content().string(not(containsString("refused"))));
    }
}
