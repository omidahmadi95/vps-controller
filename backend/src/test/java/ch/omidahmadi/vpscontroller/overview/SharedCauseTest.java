package ch.omidahmadi.vpscontroller.overview;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class SharedCauseTest {

    private static final Instant T = Instant.parse("2026-12-09T18:34:05Z");

    private static Overview.RecentOutage dns(long id, String host, long offsetSeconds, boolean resolution) {
        Instant start = T.plusSeconds(offsetSeconds);
        return new Overview.RecentOutage(id, host, start, start.plusSeconds(300), 300, 3, host, resolution);
    }

    @Test
    void nameResolutionFailingOnSeveralDomainsAtOnceIsOneGroup() {
        var groups = SharedCause.of(List.of(dns(1, "shop.example.org", 0, true), dns(2, "api.example.net", 5, true),
                dns(3, "docs.example.org", 45, true), dns(4, "mail.example.com", 150, true),
                dns(5, "late.example.com", 600, true)));

        assertThat(groups).singleElement().satisfies(g -> {
            assertThat(g.kind()).isEqualTo(SharedCause.NAME_RESOLUTION);
            assertThat(g.members()).extracting(Overview.RecentOutage::checkId).containsExactly(1L, 2L, 3L, 4L);
            assertThat(g.domains()).isEqualTo(3);
            assertThat(g.start()).isEqualTo(T);
            assertThat(g.end()).isEqualTo(T.plusSeconds(450));
        });
    }

    @Test
    void theSameMinuteAloneOrOneDomainOrTooFewIsNoGroup() {
        // simultaneous, but not name resolution: a maintenance window, not a proven shared path
        assertThat(SharedCause.of(List.of(dns(1, "a.example.org", 0, false), dns(2, "b.example.net", 0, false),
                dns(3, "c.example.com", 0, false)))).isEmpty();
        // all on one domain: that domain's own DNS, nothing shared beyond it
        assertThat(SharedCause.of(List.of(dns(1, "a.example.org", 0, true), dns(2, "b.example.org", 0, true),
                dns(3, "c.example.org", 0, true)))).isEmpty();
        assertThat(SharedCause.of(List.of(dns(1, "a.example.org", 0, true), dns(2, "b.example.net", 0, true)))).isEmpty();
    }

    @Test
    void anOngoingMemberKeepsTheGroupOpen() {
        Overview.RecentOutage open = new Overview.RecentOutage(9, "x", T, null, 60, 3, "x.example.com", true);
        assertThat(SharedCause.of(List.of(open, dns(1, "a.example.org", 10, true), dns(2, "b.example.net", 20, true))))
                .singleElement().satisfies(g -> assertThat(g.end()).isNull());
    }

    @Test
    void readsHostsAndErrorClass() {
        assertThat(SharedCause.host("https://shop.example.org:8443/health")).isEqualTo("shop.example.org");
        assertThat(SharedCause.host("not a url")).isNull();
        assertThat(SharedCause.domain("a.b.example.org")).isEqualTo("example.org");
        assertThat(SharedCause.isNameResolution("Keine Verbindung: UnresolvedAddressException")).isTrue();
        assertThat(SharedCause.isNameResolution("Zeitüberschreitung nach 10 s")).isFalse();
    }
}