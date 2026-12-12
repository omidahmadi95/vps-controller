package ch.omidahmadi.vpscontroller.drift;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import ch.omidahmadi.vpscontroller.container.ContainerService;
import ch.omidahmadi.vpscontroller.container.ContainerState;
import ch.omidahmadi.vpscontroller.container.ContainerView;
import ch.omidahmadi.vpscontroller.container.SourceUnreachableException;
import ch.omidahmadi.vpscontroller.system.MetricsUnavailableException;
import ch.omidahmadi.vpscontroller.system.PrometheusClient;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class DriftServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-30T12:00:00Z");

    private final InventoryReader inventory = mock(InventoryReader.class);
    private final ContainerService containers = mock(ContainerService.class);
    private final PrometheusClient prometheus = mock(PrometheusClient.class);

    private DriftService service(String active) {
        given(prometheus.configured()).willReturn(true);
        return new DriftService(inventory, containers, prometheus, active, "expected_paused",
                Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static ContainerView view(String name, ContainerState state) {
        return new ContainerView(name, "img:1", state, state.label(), null, null, null);
    }

    private void given3() {
        given(inventory.read()).willReturn(new Inventory(NOW.minusSeconds(3600), Map.of(
                "agent-billing", new Inventory.Agent("billing", "Billing Bot", true),
                "agent-archive", new Inventory.Agent("archive", "Archive", false))));
        given(containers.containers()).willReturn(List.of(view("agent-archive", ContainerState.STOPPED),
                view("agent-side", ContainerState.RUNNING)));
    }

    @Test
    void joinsTheThreeSourcesAndPutsTheUrgentFirst() {
        given3();
        given(prometheus.querySnapshot(anyString(), any())).willReturn(Map.of(
                "active|agent-billing", 1.0, "paused|agent-archive", 1.0,
                "active|agent-retired", 1.0, "active|agent-side", 1.0));

        DriftService.DriftReport report = service("expected_active").drift();

        assertThat(report.ruleSource()).isEqualTo(DriftService.RuleSource.OK);
        assertThat(report.inventoryGeneratedAt()).isEqualTo(NOW.minusSeconds(3600));
        assertThat(report.items()).extracting(DriftService.Item::container, DriftService.Item::verdict).containsExactly(
                org.assertj.core.groups.Tuple.tuple("agent-billing", Verdict.MISSING),
                org.assertj.core.groups.Tuple.tuple("agent-retired", Verdict.STALE_RULE),
                org.assertj.core.groups.Tuple.tuple("agent-side", Verdict.ONLY_IN_RULE),
                org.assertj.core.groups.Tuple.tuple("agent-archive", Verdict.OK));
        assertThat(report.items().get(1).stateLabel()).isEqualTo("Nicht vorhanden");
        assertThat(report.items().get(0).agentName()).isEqualTo("Billing Bot");
    }

    @Test
    void unreadableRuleWithholdsRuleFindingsButKeepsIntent() {
        given3();
        given(prometheus.querySnapshot(anyString(), any())).willThrow(new MetricsUnavailableException("down", null));

        DriftService.DriftReport report = service("expected_active").drift();

        assertThat(report.ruleSource()).isEqualTo(DriftService.RuleSource.UNAVAILABLE);
        assertThat(report.items()).extracting(DriftService.Item::container).containsExactly("agent-billing", "agent-archive");
        assertThat(report.items().get(0).verdict()).isEqualTo(Verdict.MISSING);
        assertThat(report.items().get(0).rule()).isNull();
    }

    @Test
    void noRuleConfiguredNeverAsksPrometheus() {
        given3();
        assertThat(service("").drift().ruleSource()).isEqualTo(DriftService.RuleSource.NOT_CONFIGURED);
        verify(prometheus, never()).querySnapshot(anyString(), any());
    }

    @Test
    void dockerUnreachableFailsInsteadOfCallingEverythingMissing() {
        given3();
        given(containers.containers()).willThrow(new SourceUnreachableException("weg", null));
        assertThatThrownBy(() -> service("expected_active").drift()).isInstanceOf(SourceUnreachableException.class);
    }

    @Test
    void metricNamesAreValidatedBeforeTheyReachPromQl() {
        assertThat(DriftService.expected("a:b_c", "active")).startsWith("label_replace(a:b_c,");
        assertThatThrownBy(() -> DriftService.expected("x) or vector(1", "active")).isInstanceOf(IllegalStateException.class);
    }
}
