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
    void rejectsUnsupportedRangesBeforeCallingTheSource() throws Exception {
        for (String range : List.of("30d", "", "1H", "0", "node_load1")) {
            mvc.perform(get("/api/system").param("range", range)).andExpect(status().isBadRequest());
        }
        org.mockito.Mockito.verifyNoInteractions(service);
    }

    @Test
    void serialisesTheContract() throws Exception {
        given(service.system()).willReturn(new SystemService.SystemReport(Instant.parse("2026-11-30T12:07:31Z"),
                new SystemService.Series(List.of(List.of(1796558400L, 17751031808.0)), List.of(), List.of(List.of(1796558400L, 12.5)),
                        List.of(List.of(1796558400L, 0.42)), List.of(List.of(1796558400L, 68.5)),
                        List.of(List.of(1796558400L, 7.7))),
                new SystemService.Host(1000.0, 2000.0, 0.0, 2.0, 300.0,
                        10.0, 20.0, 30.0, 40.0, 0.5, 0.2, 1.0, null)));

        mvc.perform(get("/api/system"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.checkedAt").value("2026-11-30T12:07:31Z"))
                .andExpect(jsonPath("$.series.diskFreeBytes[0][0]").value(1796558400L))
                .andExpect(jsonPath("$.series.diskFreeBytes[0][1]").value(17751031808.0))
                .andExpect(jsonPath("$.series.memoryAvailableBytes").isEmpty())
                .andExpect(jsonPath("$.series.cpuPercent[0][1]").value(12.5))
                .andExpect(jsonPath("$.series.load1[0][1]").value(0.42))
                .andExpect(jsonPath("$.series.swapUsedPercent[0][1]").value(68.5))
                .andExpect(jsonPath("$.series.cpuStealPercent[0][1]").value(7.7))
                .andExpect(jsonPath("$.host.diskTotalBytes").value(1000.0))
                .andExpect(jsonPath("$.host.memoryTotalBytes").value(2000.0))
                .andExpect(jsonPath("$.host.swapTotalBytes").value(0.0))
                .andExpect(jsonPath("$.host.cpuCores").value(2.0))
                .andExpect(jsonPath("$.host.uptimeSeconds").value(300.0))
                .andExpect(jsonPath("$.host.networkRxBytesPerSecond").value(10.0))
                .andExpect(jsonPath("$.host.networkTxBytesPerSecond").value(20.0))
                .andExpect(jsonPath("$.host.diskReadBytesPerSecond").value(30.0))
                .andExpect(jsonPath("$.host.diskWriteBytesPerSecond").value(40.0))
                .andExpect(jsonPath("$.host.load5").value(0.5))
                .andExpect(jsonPath("$.host.load15").value(0.2))
                .andExpect(jsonPath("$.host.cpuIoWaitPercent").value(1.0))
                .andExpect(jsonPath("$.host", org.hamcrest.Matchers.hasKey("inodesUsedPercent")))
                .andExpect(jsonPath("$.host.inodesUsedPercent").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test
    void forwardsEverySupportedRange() throws Exception {
        for (String range : List.of("1h", "6h", "24h", "7d")) {
            given(service.system(range)).willReturn(new SystemService.SystemReport(
                    Instant.parse("2026-11-30T12:07:31Z"),
                    new SystemService.Series(List.of(), List.of(), List.of(), List.of(), List.of(), List.of()),
                    new SystemService.Host(null, null, null, null, null, null, null, null, null, null, null, null, null)));
            mvc.perform(get("/api/system").param("range", range)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.host").isMap())
                    .andExpect(jsonPath("$.host.cpuCores").value(org.hamcrest.Matchers.nullValue()));
            org.mockito.Mockito.verify(service).system(range);
        }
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

    @Test
    void filesystemsShareTheSame503() throws Exception {
        given(service.filesystems()).willThrow(new MetricsUnavailableException("http://10.0.0.9:9090 refused", null));

        mvc.perform(get("/api/filesystems"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().string(not(containsString("10.0.0.9"))));
    }

    @Test
    void directoriesAnswer404ForAnUnknownPathAnd503WithoutAScan() throws Exception {
        given(service.directories("/nope")).willThrow(new java.util.NoSuchElementException("Ordner nicht in der Erfassung: /nope"));
        given(service.directories(null)).willThrow(new java.util.NoSuchElementException("Keine Ordnergrössen erfasst"));
        mvc.perform(get("/api/directories").param("path", "/nope")).andExpect(status().isNotFound());
        mvc.perform(get("/api/directories")).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.detail").value("Keine Ordnergrössen erfasst."));
    }
}
