package ch.omidahmadi.vpscontroller.container;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;

/**
 * Where Docker's share of the disk goes: per kind (images, containers, volumes, build cache) how much is in use and
 * how much would be freed, plus the largest single images and volumes. {@code /system/df} walks every layer and takes
 * seconds, so one answer is kept for five minutes and its age travels with it.
 */
@Service
public class DockerDiskService {

    static final Duration MAX_AGE = Duration.ofMinutes(5);
    static final int TOP = 6;

    public record Kind(String key, Long count, Long active, Long sizeBytes, Long reclaimableBytes) {
    }

    /** {@code sizeBytes} of an image is its own layers only: what deleting it would free, not the shared base. */
    public record Item(String name, long sizeBytes, long users) {
    }

    public record DockerDiskReport(Instant measuredAt, List<Kind> kinds, List<Item> images, List<Item> volumes) {
    }

    private final DockerClient docker;
    private final Clock clock;
    private DockerDiskReport cached;

    public DockerDiskService(DockerClient docker, Clock clock) {
        this.docker = docker;
        this.clock = clock;
    }

    /** A failed read is never cached: the next request asks Docker again. */
    public synchronized DockerDiskReport report() {
        Instant now = clock.instant();
        if (cached == null || cached.measuredAt().plus(MAX_AGE).isBefore(now)) {
            cached = from(docker.diskUsage(), now);
        }
        return cached;
    }

    static DockerDiskReport from(DockerDiskUsage df, Instant at) {
        List<Kind> kinds = Stream.of(kind("images", df.imageUsage()), kind("containers", df.containerUsage()),
                kind("volumes", df.volumeUsage()), kind("buildCache", df.buildCacheUsage())).toList();
        List<Item> images = df.images() == null ? List.of() : df.images().stream()
                .filter(i -> i.size() >= 0)
                .map(i -> new Item(imageName(i), i.size() - Math.max(0, i.sharedSize()), i.containers()))
                .sorted(Comparator.comparingLong(Item::sizeBytes).reversed()).limit(TOP).toList();
        List<Item> volumes = df.volumes() == null ? List.of() : df.volumes().stream()
                .filter(v -> v.usageData() != null && v.usageData().size() >= 0)
                .map(v -> new Item(v.name(), v.usageData().size(), v.usageData().refCount()))
                .sorted(Comparator.comparingLong(Item::sizeBytes).reversed()).limit(TOP).toList();
        return new DockerDiskReport(at, kinds, images, volumes);
    }

    /** Older engines omit the summaries: the kind stays with unknown figures rather than invented zeros. */
    private static Kind kind(String key, DockerDiskUsage.Usage u) {
        return u == null ? new Kind(key, null, null, null, null)
                : new Kind(key, u.totalCount(), u.activeCount(), u.totalSize(), u.reclaimable());
    }

    private static String imageName(DockerDiskUsage.Image i) {
        if (i.repoTags() != null) {
            for (String tag : i.repoTags()) {
                if (!"<none>:<none>".equals(tag)) {
                    return tag;
                }
            }
        }
        String id = i.id() == null ? "" : i.id().replace("sha256:", "");
        return "ohne Tag " + id.substring(0, Math.min(12, id.length()));
    }
}
