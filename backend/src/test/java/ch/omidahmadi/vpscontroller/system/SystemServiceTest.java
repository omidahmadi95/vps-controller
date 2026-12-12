package ch.omidahmadi.vpscontroller.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class SystemServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-30T12:07:31Z");
    private static final List<List<Number>> POINTS = List.of(List.of(1796558400L, 1.5));

    private final PrometheusClient client = mock(PrometheusClient.class);
    private final SystemService service = new SystemService(client, Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void asksTwentyFourHoursInOneMinuteStepsEndingNow() {
        given(client.queryRange(anyString(), any(), any(), any())).willReturn(List.of(POINTS));

        SystemService.SystemReport report = service.system();

        Instant end = NOW;
        ArgumentCaptor<String> queries = ArgumentCaptor.forClass(String.class);
        verify(client, org.mockito.Mockito.times(6))
                .queryRange(queries.capture(), eq(end.minus(Duration.ofHours(24))), eq(end), eq(Duration.ofMinutes(1)));
        assertThat(queries.getAllValues()).allSatisfy(q -> assertThat(q).contains("up == 1"));
        assertThat(report.checkedAt()).isEqualTo(NOW);
        assertThat(report.series().load1()).isEqualTo(POINTS);
    }

    @Test
    void supportedWindowsKeepSixQueriesAndOneSnapshot() {
        String[] ranges = {"1h", "6h", "24h", "7d"};
        long[] hours = {1, 6, 24, 168};
        long[] steps = {15, 30, 60, 300};
        for (int i = 0; i < ranges.length; i++) {
            org.mockito.Mockito.reset(client);
            given(client.queryRange(anyString(), any(), any(), any())).willReturn(List.of(POINTS));
            given(client.querySnapshot(anyString(), eq(NOW)))
                    .willReturn(java.util.Map.of("cpuCores", 2.0, "swapTotalBytes", 0.0));
            var report = service.system(ranges[i]);
            verify(client, org.mockito.Mockito.times(6)).queryRange(anyString(),
                    eq(NOW.minus(Duration.ofHours(hours[i]))), eq(NOW), eq(Duration.ofSeconds(steps[i])));
            verify(client).querySnapshot(SystemService.HOST, NOW);
            assertThat(report.host().cpuCores()).isEqualTo(2.0);
            assertThat(report.host().swapTotalBytes()).isZero();
            assertThat(report.host().diskTotalBytes()).isNull();
        }
    }

    @Test
    void groupsVolumesByMountpointAndDropsOnesWithoutSize() {
        given(client.querySnapshot(eq(SystemService.FILESYSTEMS), eq(NOW))).willReturn(java.util.Map.of(
                "size|/", 100.0, "avail|/", 10.0, "inodes|/", 5.0, "trend|/", -2.0, "swing|/", 14.0,
                "readonly|/", 0.0, "error|/", 1.0, "size|/boot", 1.0, "trend|/orphan", -1.0));

        var report = service.filesystems();

        assertThat(report.checkedAt()).isEqualTo(NOW);
        assertThat(report.filesystems()).containsExactly(
                new SystemService.Filesystem("/", 100.0, 10.0, 5.0, -2.0, 14.0, false, true),
                new SystemService.Filesystem("/boot", 1.0, null, null, null, null, null, null));
        assertThat(SystemService.FILESYSTEMS).contains("up == 1").contains("[7d]");
    }

    @Test
    void mapsEveryHostFieldWithoutScaling() {
        String[] fields = {"diskTotalBytes", "memoryTotalBytes", "swapTotalBytes", "cpuCores", "uptimeSeconds",
                "networkRxBytesPerSecond", "networkTxBytesPerSecond", "diskReadBytesPerSecond",
                "diskWriteBytesPerSecond", "load5", "load15", "cpuIoWaitPercent", "inodesUsedPercent"};
        var snapshot = new java.util.HashMap<String, Double>();
        for (int i = 0; i < fields.length; i++) {
            snapshot.put(fields[i], (double) i);
        }
        given(client.querySnapshot(anyString(), any())).willReturn(snapshot);
        assertThat(service.system().host()).isEqualTo(new SystemService.Host(
                0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0));
    }

    @Test
    void aFailedSnapshotDoesNotReturnAnApparentlyCompleteReport() {
        given(client.querySnapshot(anyString(), any())).willThrow(new MetricsUnavailableException("down", null));
        assertThatThrownBy(service::system).isInstanceOf(MetricsUnavailableException.class);
    }

    @Test
    void hostQueryIsGuardedAndExcludesVirtualDevices() {
        assertThat(SystemService.HOST).contains("host_field", "up == 1", "timestamp(up)",
                "device!~", "lo|", "sr[0-9]+", "count by (instance, job)");
    }

    @Test
    void eachMetricComesFromItsOwnFixedQuery() {
        List<List<Number>> disk = List.of(List.of(1L, 10.0));
        List<List<Number>> mem = List.of(List.of(1L, 20.0));
        List<List<Number>> cpu = List.of(List.of(1L, 30.0));
        List<List<Number>> load = List.of(List.of(1L, 40.0));
        List<List<Number>> swap = List.of(List.of(1L, 50.0));
        List<List<Number>> steal = List.of(List.of(1L, 60.0));
        given(client.queryRange(contains("node_filesystem_avail_bytes{mountpoint=\"/\""), any(), any(), any())).willReturn(List.of(disk));
        given(client.queryRange(contains("node_memory_MemAvailable_bytes"), any(), any(), any())).willReturn(List.of(mem));
        given(client.queryRange(contains("node_cpu_seconds_total{mode=\"idle\"}"), any(), any(), any())).willReturn(List.of(cpu));
        given(client.queryRange(contains("node_load1"), any(), any(), any())).willReturn(List.of(load));
        given(client.queryRange(contains("node_memory_SwapFree_bytes"), any(), any(), any())).willReturn(List.of(swap));
        given(client.queryRange(contains("mode=\"steal\""), any(), any(), any())).willReturn(List.of(steal));

        SystemService.Series s = service.system().series();

        assertThat(s.swapUsedPercent()).isEqualTo(swap);
        assertThat(s.cpuStealPercent()).isEqualTo(steal);
        assertThat(s.diskFreeBytes()).isEqualTo(disk);
        assertThat(s.memoryAvailableBytes()).isEqualTo(mem);
        assertThat(s.cpuPercent()).isEqualTo(cpu);
        assertThat(s.load1()).isEqualTo(load);
    }

    @Test
    void noSeriesOrMoreThanOneHostIsEmptyNotAGuess() {
        given(client.queryRange(contains("node_filesystem_avail_bytes"), any(), any(), any())).willReturn(List.of());
        given(client.queryRange(contains("node_memory_MemAvailable_bytes"), any(), any(), any())).willReturn(List.of(POINTS, POINTS));
        given(client.queryRange(contains("node_cpu_seconds_total"), any(), any(), any())).willReturn(List.of(POINTS));
        given(client.queryRange(contains("node_load1"), any(), any(), any())).willReturn(List.of(POINTS));

        SystemService.Series s = service.system().series();

        assertThat(s.diskFreeBytes()).isEmpty();
        assertThat(s.memoryAvailableBytes()).isEmpty();
        assertThat(s.cpuPercent()).isEqualTo(POINTS);
    }

    @Test
    void anUnavailableSourceFailsTheWholeAnswer() {
        given(client.queryRange(anyString(), any(), any(), any())).willThrow(new MetricsUnavailableException("down", null));
        assertThatThrownBy(service::system).isInstanceOf(MetricsUnavailableException.class);
    }
}