package ch.omidahmadi.vpscontroller.system;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

/**
 * One level of the directory-size tree a host timer writes for node-exporter ({@code vps_controller_dir_bytes}).
 * The scan only knows sizes, so this is a map of where space goes, not a file browser. Directories below the
 * scan's size floor are not listed; their bytes stay in the parent and appear as the rest.
 */
public final class Directories {

    /** The timer runs every 30 minutes: three missed scans make the figures stale. */
    static final Duration STALE_AFTER = Duration.ofMinutes(90);

    public record Entry(String path, String name, long bytes, boolean hasChildren) {
    }

    public record DirectoryReport(Instant checkedAt, Instant scannedAt, boolean stale, String root, String path,
                                  long bytes, long restBytes, List<Entry> children) {
    }

    private Directories() {
    }

    /**
     * @param sizes path to bytes, as scanned
     * @param path  the directory to open; null opens the root (the shortest path)
     * @throws NoSuchElementException when the scan holds no such directory
     */
    static DirectoryReport level(Map<String, Double> sizes, String path, Instant scannedAt, Instant now) {
        String root = sizes.keySet().stream().min(Comparator.comparingInt(String::length).thenComparing(p -> p))
                .orElseThrow(() -> new NoSuchElementException("Keine Ordnergrössen erfasst"));
        String open = path == null || path.isBlank() ? root : path;
        Double bytes = sizes.get(open);
        if (bytes == null) {
            throw new NoSuchElementException("Ordner nicht in der Erfassung: " + open);
        }
        List<Entry> children = sizes.entrySet().stream().filter(e -> isChild(open, e.getKey()))
                .map(e -> new Entry(e.getKey(), e.getKey().substring(open.length() + 1), e.getValue().longValue(),
                        sizes.keySet().stream().anyMatch(k -> isChild(e.getKey(), k))))
                .sorted(Comparator.comparingLong(Entry::bytes).reversed().thenComparing(Entry::name))
                .toList();
        long rest = Math.max(0, bytes.longValue() - children.stream().mapToLong(Entry::bytes).sum());
        boolean stale = scannedAt == null || scannedAt.plus(STALE_AFTER).isBefore(now);
        return new DirectoryReport(now, scannedAt, stale, root, open, bytes.longValue(), rest, children);
    }

    private static boolean isChild(String parent, String candidate) {
        return candidate.length() > parent.length() + 1 && candidate.startsWith(parent + "/")
                && candidate.indexOf('/', parent.length() + 1) < 0;
    }
}
