package ch.omidahmadi.vpscontroller.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.NoSuchElementException;
import org.junit.jupiter.api.Test;

class DirectoriesTest {

    private static final Instant NOW = Instant.parse("2026-11-30T12:00:00Z");

    // Synthetic scan: anything under /data/www fell under the size floor, so it is only in /data/www.
    private static final Map<String, Double> SIZES = Map.of(
            "/data", 1000.0, "/data/apps", 700.0, "/data/apps/billing", 650.0, "/data/www", 200.0,
            "/data/apps/billing/db", 600.0, "/data/apps-old", 50.0);

    @Test
    void opensTheRootByDefaultAndListsOnlyDirectChildrenLargestFirst() {
        var r = Directories.level(SIZES, null, NOW.minusSeconds(60), NOW);

        assertThat(r.root()).isEqualTo("/data");
        assertThat(r.path()).isEqualTo("/data");
        // /data/apps-old shares a prefix with /data/apps but is a sibling, not a child
        assertThat(r.children()).containsExactly(new Directories.Entry("/data/apps", "apps", 700, true),
                new Directories.Entry("/data/www", "www", 200, false),
                new Directories.Entry("/data/apps-old", "apps-old", 50, false));
        assertThat(r.restBytes()).isEqualTo(50);
        assertThat(r.stale()).isFalse();
    }

    @Test
    void opensADeeperLevelAndNeverReportsANegativeRest() {
        assertThat(Directories.level(Map.of("/data", 10.0, "/data/a", 6.0, "/data/b", 6.0), "/data", NOW, NOW)
                .restBytes()).isZero();
        assertThat(Directories.level(SIZES, "/data/apps/billing", NOW, NOW).children())
                .containsExactly(new Directories.Entry("/data/apps/billing/db", "db", 600, false));
    }

    @Test
    void oldOrMissingScanTimeIsStale() {
        assertThat(Directories.level(SIZES, null, NOW.minus(Duration.ofMinutes(91)), NOW).stale()).isTrue();
        assertThat(Directories.level(SIZES, null, null, NOW).stale()).isTrue();
    }

    @Test
    void unknownPathAndEmptyScanAreErrors() {
        assertThatThrownBy(() -> Directories.level(SIZES, "/etc", NOW, NOW)).isInstanceOf(NoSuchElementException.class)
                .hasMessageStartingWith("Ordner nicht");
        assertThatThrownBy(() -> Directories.level(Map.of(), null, NOW, NOW)).hasMessageStartingWith("Keine");
    }
}
