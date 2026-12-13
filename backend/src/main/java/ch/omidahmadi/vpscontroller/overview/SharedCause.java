package ch.omidahmadi.vpscontroller.overview;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * Groups outages only by a part of their path they provably share — never by the minute alone, because a
 * maintenance window folds unrelated services together.
 *
 * <p>The one shared part this data can prove: when name resolution fails for several services on different
 * domains within the same couple of minutes, those domains did not all lose their own DNS at once; what they share
 * is the resolver of the probing server (or a common DNS provider). Other simultaneous failures stay separate.
 */
final class SharedCause {

    static final String NAME_RESOLUTION = "NAME_RESOLUTION";
    /** Starts within this distance of the previous member join the same group. */
    static final Duration WINDOW = Duration.ofMinutes(2);
    static final int MIN_MEMBERS = 3;

    private SharedCause() {
    }

    static boolean isNameResolution(String error) {
        return error != null && error.contains("UnresolvedAddressException");
    }

    static String host(String url) {
        try {
            return url == null ? null : URI.create(url).getHost();
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** shortcut: last two labels, so example.co.uk counts as co.uk; upgrade to the public suffix list if that bites. */
    static String domain(String host) {
        if (host == null) {
            return null;
        }
        String[] p = host.split("\\.");
        return p.length < 2 ? host : p[p.length - 2] + "." + p[p.length - 1];
    }

    static List<Overview.OutageGroup> of(List<Overview.RecentOutage> outages) {
        List<Overview.RecentOutage> dns = outages.stream().filter(Overview.RecentOutage::nameResolution)
                .sorted(Comparator.comparing(Overview.RecentOutage::start)).toList();
        List<Overview.OutageGroup> groups = new ArrayList<>();
        List<Overview.RecentOutage> run = new ArrayList<>();
        for (Overview.RecentOutage o : dns) {
            if (!run.isEmpty() && Duration.between(run.getLast().start(), o.start()).compareTo(WINDOW) > 0) {
                close(run, groups);
                run = new ArrayList<>();
            }
            run.add(o);
        }
        close(run, groups);
        groups.sort(Comparator.comparing(Overview.OutageGroup::start).reversed());
        return groups;
    }

    private static void close(List<Overview.RecentOutage> run, List<Overview.OutageGroup> groups) {
        int domains = (int) run.stream().map(o -> domain(o.host())).filter(Objects::nonNull).distinct().count();
        // one domain failing for several names is that domain's own DNS: no shared cause beyond it
        if (run.size() < MIN_MEMBERS || domains < 2) {
            return;
        }
        Instant end = run.stream().anyMatch(o -> o.end() == null) ? null
                : run.stream().map(Overview.RecentOutage::end).max(Comparator.naturalOrder()).orElse(null);
        groups.add(new Overview.OutageGroup(NAME_RESOLUTION, run.getFirst().start(), end, domains, List.copyOf(run)));
    }
}
