package ch.omidahmadi.vpscontroller.drift;

import ch.omidahmadi.vpscontroller.container.ContainerState;

/**
 * The comparison itself, free of I/O. Three sources, each with its own job: the inventory states intent, the alert
 * rule decides whether an outage is ever announced, Docker says what is. A disagreement between the first two is a
 * finding in its own right — a rule that expects a retired container cries wolf, a rule that misses an enabled
 * agent stays silent when it dies.
 */
public final class DriftRules {

    private DriftRules() {
    }

    /**
     * @param rule  null when the alert rule could not be read; rule findings are then withheld, never guessed
     * @param state null when Docker does not list the container at all
     */
    public static Verdict classify(Expectation inventory, Expectation rule, ContainerState state) {
        boolean absent = state == null;
        // DEGRADED and UNKNOWN are deliberately neither: a crashed or unclear container is the container view's alarm.
        boolean off = absent || state == ContainerState.STOPPED;
        if (inventory == Expectation.ACTIVE && off) {
            return Verdict.MISSING;
        }
        if (inventory == Expectation.PAUSED && state == ContainerState.RUNNING) {
            return Verdict.UNEXPECTED;
        }
        if (rule == null) {
            return Verdict.OK;
        }
        if (inventory == Expectation.NONE) {
            if (rule == Expectation.ACTIVE && absent) {
                return Verdict.STALE_RULE;
            }
            return rule == Expectation.NONE ? Verdict.OK : Verdict.ONLY_IN_RULE;
        }
        return rule == inventory ? Verdict.OK : Verdict.RULE_MISMATCH;
    }
}
