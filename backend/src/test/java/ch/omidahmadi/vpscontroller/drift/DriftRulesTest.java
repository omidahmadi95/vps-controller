package ch.omidahmadi.vpscontroller.drift;

import static org.assertj.core.api.Assertions.assertThat;

import ch.omidahmadi.vpscontroller.container.ContainerState;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class DriftRulesTest {

    @ParameterizedTest(name = "{0} / rule {1} / docker {2} -> {3}")
    @CsvSource(nullValues = "-", value = {
            // intent says run
            "ACTIVE, ACTIVE,  RUNNING,  OK",
            "ACTIVE, ACTIVE,  STOPPED,  MISSING",
            "ACTIVE, ACTIVE,  -,        MISSING",
            "ACTIVE, -,       -,        MISSING",       // missing even when the rule is unreadable
            "ACTIVE, ACTIVE,  DEGRADED, OK",            // crashed is the container view's red, not drift
            "ACTIVE, NONE,    RUNNING,  RULE_MISMATCH", // an outage would stay silent
            "ACTIVE, PAUSED,  RUNNING,  RULE_MISMATCH",
            // intent says off
            "PAUSED, PAUSED,  STOPPED,  OK",
            "PAUSED, PAUSED,  -,        OK",
            "PAUSED, PAUSED,  RUNNING,  UNEXPECTED",
            "PAUSED, ACTIVE,  STOPPED,  RULE_MISMATCH", // the rule would alarm for a deliberate pause
            "PAUSED, -,       STOPPED,  OK",
            // inventory does not know the container
            "NONE,   ACTIVE,  -,        STALE_RULE",    // the retired container still expected
            "NONE,   ACTIVE,  RUNNING,  ONLY_IN_RULE",
            "NONE,   PAUSED,  STOPPED,  ONLY_IN_RULE",
            "NONE,   NONE,    RUNNING,  OK",
            "NONE,   -,       -,        OK",
    })
    void classifies(Expectation inventory, Expectation rule, ContainerState state, Verdict expected) {
        assertThat(DriftRules.classify(inventory, rule, state)).isEqualTo(expected);
    }
}
