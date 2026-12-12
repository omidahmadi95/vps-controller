package ch.omidahmadi.vpscontroller.container;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class DockerDiskServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-30T12:00:00Z");

    private static DockerDiskUsage usage() {
        return new DockerDiskUsage(
                List.of(new DockerDiskUsage.Image("sha256:aaa", List.of("base:1"), 1000, 900, 2),
                        new DockerDiskUsage.Image("sha256:0123456789abcdef", List.of("<none>:<none>"), 400, 0, 0),
                        new DockerDiskUsage.Image("sha256:ccc", null, -1, -1, 0)),
                List.of(new DockerDiskUsage.Volume("db-data", new DockerDiskUsage.UsageData(700, 1)),
                        new DockerDiskUsage.Volume("orphan", new DockerDiskUsage.UsageData(50, 0)),
                        new DockerDiskUsage.Volume("unknown", null)),
                new DockerDiskUsage.Usage(3L, 1L, 1400L, 400L), new DockerDiskUsage.Usage(2L, 1L, 10L, 5L),
                new DockerDiskUsage.Usage(2L, 1L, 750L, 50L), null);
    }

    @Test
    void ranksImagesByTheirOwnLayersNotTheSharedBase() {
        var report = DockerDiskService.from(usage(), NOW);

        // base:1 is 1000 in total but 900 shared: deleting it frees 100, the untagged 400 frees more
        assertThat(report.images()).containsExactly(new DockerDiskService.Item("ohne Tag 0123456789ab", 400, 0),
                new DockerDiskService.Item("base:1", 100, 2));
        assertThat(report.volumes()).containsExactly(new DockerDiskService.Item("db-data", 700, 1),
                new DockerDiskService.Item("orphan", 50, 0));
        assertThat(report.kinds()).extracting(DockerDiskService.Kind::key)
                .containsExactly("images", "containers", "volumes", "buildCache");
        assertThat(report.kinds().get(0).reclaimableBytes()).isEqualTo(400L);
        assertThat(report.kinds().get(3).sizeBytes()).isNull();
    }

    @Test
    void keepsOneAnswerForFiveMinutesAndNeverCachesAFailure() {
        DockerClient docker = mock(DockerClient.class);
        AtomicReference<Instant> now = new AtomicReference<>(NOW);
        Clock clock = new Clock() {
            public ZoneId getZone() { return ZoneOffset.UTC; }
            public Clock withZone(ZoneId zone) { return this; }
            public Instant instant() { return now.get(); }
        };
        DockerDiskService service = new DockerDiskService(docker, clock);
        given(docker.diskUsage()).willThrow(new SourceUnreachableException("weg", null)).willReturn(usage());

        assertThatThrownBy(service::report).isInstanceOf(SourceUnreachableException.class);
        assertThat(service.report().measuredAt()).isEqualTo(NOW);
        now.set(NOW.plus(Duration.ofMinutes(5)));
        assertThat(service.report().measuredAt()).isEqualTo(NOW);
        now.set(NOW.plus(Duration.ofMinutes(5)).plusSeconds(1));
        assertThat(service.report().measuredAt()).isEqualTo(now.get());
        verify(docker, times(3)).diskUsage();
    }
}
