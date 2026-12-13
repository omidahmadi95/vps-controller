package ch.omidahmadi.vpscontroller.system;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * Selected host series and snapshot, from fixed server-side queries only. Every query keeps a sample
 * only while its target's {@code up} is 1, so a dead exporter turns into a gap, never a frozen last value.
 */
@Service
public class SystemService {

    public record Series(List<List<Number>> diskFreeBytes, List<List<Number>> memoryAvailableBytes,
                         List<List<Number>> cpuPercent, List<List<Number>> load1,
                         List<List<Number>> swapUsedPercent, List<List<Number>> cpuStealPercent) {
    }

    public record Host(Double diskTotalBytes, Double memoryTotalBytes, Double swapTotalBytes, Double cpuCores,
                       Double uptimeSeconds, Double networkRxBytesPerSecond, Double networkTxBytesPerSecond,
                       Double diskReadBytesPerSecond, Double diskWriteBytesPerSecond, Double load5, Double load15,
                       Double cpuIoWaitPercent, Double inodesUsedPercent) {
    }

    public record SystemReport(Instant checkedAt, Series series, Host host) {
    }

    /**
     * One mounted volume. {@code availBytesPerDay} is the 7-day trend of free space (negative = it fills);
     * {@code availSwingBytes} is how far free space moved in those 7 days, so a client can tell a steady slope
     * from steps (cleanups, image loads) that a straight line only pretends to explain.
     */
    public record Filesystem(String mountpoint, Double sizeBytes, Double availBytes, Double inodesUsedPercent,
                             Double availBytesPerDay, Double availSwingBytes, Boolean readonly, Boolean deviceError) {
    }

    public record FilesystemReport(Instant checkedAt, List<Filesystem> filesystems) {
    }

    private static final String FRESH = " and on (instance, job) (up == 1 and time() - timestamp(up) < 60)";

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

    private static final String ROOT = "{mountpoint=\"/\",fstype!~\"tmpfs|overlay|rootfs\"}";
    private static final String NETWORK = "{device!~\"lo|veth.*|docker.*|br-.*|virbr.*|vnet.*|tun.*|tap.*\"}";
    private static final String DISKS = "{device!~\"sr[0-9]+|loop[0-9]+|ram[0-9]+|fd[0-9]+\"}";

    // One instant vector, with a stable field label so no extra range queries are needed.
    static final String HOST = String.join(" or ",
            field("diskTotalBytes", "node_filesystem_size_bytes" + ROOT),
            field("memoryTotalBytes", "node_memory_MemTotal_bytes"),
            field("swapTotalBytes", "node_memory_SwapTotal_bytes"),
            field("cpuCores", "count by (instance, job) (node_cpu_seconds_total{mode=\"idle\"})"),
            field("uptimeSeconds", "time() - node_boot_time_seconds"),
            field("networkRxBytesPerSecond", "sum by (instance, job) (rate(node_network_receive_bytes_total" + NETWORK + "[5m]))"),
            field("networkTxBytesPerSecond", "sum by (instance, job) (rate(node_network_transmit_bytes_total" + NETWORK + "[5m]))"),
            field("diskReadBytesPerSecond", "sum by (instance, job) (rate(node_disk_read_bytes_total" + DISKS + "[5m]))"),
            field("diskWriteBytesPerSecond", "sum by (instance, job) (rate(node_disk_written_bytes_total" + DISKS + "[5m]))"),
            field("load5", "node_load5"), field("load15", "node_load15"),
            field("cpuIoWaitPercent", "100 * avg by (instance, job) (rate(node_cpu_seconds_total{mode=\"iowait\"}[5m]))"),
            field("inodesUsedPercent", "100 * (1 - node_filesystem_files_free" + ROOT + " / node_filesystem_files" + ROOT + ")"));

    private static final String VOLUMES = "{fstype!~\"tmpfs|overlay|rootfs|squashfs|nsfs|ramfs\"}";

    // Same snapshot trick per volume: the field label carries "<field>|<mountpoint>".
    static final String FILESYSTEMS = String.join(" or ",
            volume("size", "node_filesystem_size_bytes" + VOLUMES),
            volume("avail", "node_filesystem_avail_bytes" + VOLUMES),
            volume("inodes", "100 * (1 - node_filesystem_files_free" + VOLUMES + " / node_filesystem_files" + VOLUMES + ")"),
            volume("trend", "86400 * deriv(node_filesystem_avail_bytes" + VOLUMES + "[7d])"),
            volume("swing", "max_over_time(node_filesystem_avail_bytes" + VOLUMES + "[7d]) - min_over_time(node_filesystem_avail_bytes" + VOLUMES + "[7d])"),
            volume("readonly", "node_filesystem_readonly" + VOLUMES),
            volume("error", "node_filesystem_device_error" + VOLUMES));

    private static String volume(String name, String query) {
        return "label_replace((" + query + ")" + FRESH + ", \"host_field\", \"" + name + "|$1\", \"mountpoint\", \"(.+)\")";
    }

    private static String field(String name, String query) {
        return "label_replace((" + query + ")" + FRESH + ", \"host_field\", \"" + name + "\", \"__name__\", \".*\")";
    }

    private final PrometheusClient client;
    private final Clock clock;

    public SystemService(PrometheusClient client, Clock clock) {
        this.client = client;
        this.clock = clock;
    }

    public SystemReport system() {
        return system("24h");
    }

    public SystemReport system(String range) {
        Duration window = switch (range) {
            case "1h" -> Duration.ofHours(1);
            case "6h" -> Duration.ofHours(6);
            case "24h" -> Duration.ofHours(24);
            case "7d" -> Duration.ofDays(7);
            default -> throw new IllegalArgumentException("Unsupported system range");
        };
        Duration step = Duration.ofSeconds(switch (range) {
            case "1h" -> 15;
            case "6h" -> 30;
            case "24h" -> 60;
            default -> 300;
        });
        Instant now = clock.instant();
        Instant end = Instant.ofEpochSecond(now.getEpochSecond());
        Instant start = end.minus(window);
        Series series = new Series(single(DISK, start, end, step), single(MEMORY, start, end, step),
                single(CPU, start, end, step), single(LOAD, start, end, step), single(SWAP, start, end, step),
                single(STEAL, start, end, step));
        Map<String, Double> h = client.querySnapshot(HOST, end);
        Host host = new Host(h.get("diskTotalBytes"), h.get("memoryTotalBytes"), h.get("swapTotalBytes"),
                h.get("cpuCores"), h.get("uptimeSeconds"), h.get("networkRxBytesPerSecond"),
                h.get("networkTxBytesPerSecond"), h.get("diskReadBytesPerSecond"), h.get("diskWriteBytesPerSecond"),
                h.get("load5"), h.get("load15"), h.get("cpuIoWaitPercent"), h.get("inodesUsedPercent"));
        return new SystemReport(now, series, host);
    }

    public FilesystemReport filesystems() {
        Instant now = clock.instant();
        Map<String, Double> v = client.querySnapshot(FILESYSTEMS, Instant.ofEpochSecond(now.getEpochSecond()));
        // A volume exists only with a known size; a lone trend or inode figure without it is not a volume.
        List<Filesystem> list = v.keySet().stream().filter(k -> k.startsWith("size|")).map(k -> k.substring(5)).sorted()
                .map(m -> new Filesystem(m, v.get("size|" + m), v.get("avail|" + m), v.get("inodes|" + m), v.get("trend|" + m),
                        v.get("swing|" + m), flag(v.get("readonly|" + m)), flag(v.get("error|" + m))))
                .toList();
        return new FilesystemReport(now, list);
    }

    static final String DIRECTORIES = "label_replace(vps_controller_dir_bytes, \"host_field\", \"dir|$1\", \"path\", \"(.+)\")"
            + " or label_replace(vps_controller_dir_scan_timestamp_seconds, \"host_field\", \"scan\", \"__name__\", \".*\")";

    public Directories.DirectoryReport directories(String path) {
        Instant now = clock.instant();
        Map<String, Double> v = client.querySnapshot(DIRECTORIES, Instant.ofEpochSecond(now.getEpochSecond()));
        Map<String, Double> sizes = new java.util.HashMap<>();
        v.forEach((k, bytes) -> {
            if (k.startsWith("dir|")) {
                sizes.put(k.substring(4), bytes);
            }
        });
        Double scan = v.get("scan");
        return Directories.level(sizes, path, scan == null ? null : Instant.ofEpochSecond(scan.longValue()), now);
    }

    /** A missing gauge is unknown (null), not "fine". */
    private static Boolean flag(Double v) {
        return v == null ? null : v != 0;
    }

    /** A single-host view: no series or several (which host?) both mean "no data", never a guess. */
    private List<List<Number>> single(String query, Instant start, Instant end, Duration step) {
        List<List<List<Number>>> series = client.queryRange(query, start, end, step);
        return series.size() == 1 ? series.getFirst() : List.of();
    }
}