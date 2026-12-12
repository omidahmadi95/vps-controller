package ch.omidahmadi.vpscontroller.system;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;

/**
 * The host series of the last 24 hours, from fixed server-side queries only. Every query keeps a sample
 * only while its target's {@code up} is 1, so a dead exporter turns into a gap, never a frozen last value.
 */
@Service
public class SystemService {

    public record Series(List<List<Number>> diskFreeBytes, List<List<Number>> memoryAvailableBytes,
                         List<List<Number>> cpuPercent, List<List<Number>> load1,
                         List<List<Number>> swapUsedPercent, List<List<Number>> cpuStealPercent) {
    }

    public record SystemReport(Instant checkedAt, Series series) {
    }

    static final Duration WINDOW = Duration.ofHours(24);
    /**
     * Prometheus scrapes every 15 s. A five-minute step made the headline figure up to five minutes old and
     * averaged real spikes away; one minute keeps 1440 points per series, which uPlot draws without effort.
     */
    static final Duration STEP = Duration.ofMinutes(1);
    private static final String FRESH = " and on (instance, job) up == 1";

    static final String DISK = "node_filesystem_avail_bytes{mountpoint=\"/\",fstype!~\"tmpfs|overlay|rootfs\"}" + FRESH;
    static final String MEMORY = "node_memory_MemAvailable_bytes" + FRESH;
    static final String CPU = "100 * (1 - avg by (instance, job) (rate(node_cpu_seconds_total{mode=\"idle\"}[5m])))" + FRESH;
    static final String LOAD = "node_load1" + FRESH;
    /**
     * Swap and steal are the two numbers that explain a host that crawls without being out of memory: swap in
     * use is overcommitment, steal is time the hypervisor gave to somebody else. Both missing from the four
     * original series, and the operator asked for exactly these two.
     */
    static final String SWAP = "100 * (1 - node_memory_SwapFree_bytes / node_memory_SwapTotal_bytes)" + FRESH;
    static final String STEAL = "100 * avg by (instance, job) (rate(node_cpu_seconds_total{mode=\"steal\"}[5m]))"
            + FRESH;

    private final PrometheusClient client;
    private final Clock clock;

    public SystemService(PrometheusClient client, Clock clock) {
        this.client = client;
        this.clock = clock;
    }

    public SystemReport system() {
        Instant now = clock.instant();
        // Align to the step so consecutive refreshes return the same timestamps.
        Instant end = Instant.ofEpochSecond(now.getEpochSecond() / STEP.toSeconds() * STEP.toSeconds());
        Instant start = end.minus(WINDOW);
        return new SystemReport(now, new Series(single(DISK, start, end), single(MEMORY, start, end),
                single(CPU, start, end), single(LOAD, start, end), single(SWAP, start, end),
                single(STEAL, start, end)));
    }

    /** A single-host view: no series or several (which host?) both mean "no data", never a guess. */
    private List<List<Number>> single(String query, Instant start, Instant end) {
        List<List<List<Number>>> series = client.queryRange(query, start, end, STEP);
        return series.size() == 1 ? series.getFirst() : List.of();
    }
}
