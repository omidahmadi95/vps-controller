package ch.omidahmadi.vpscontroller.drift;

/** Outcome of comparing intent, alert rule and Docker for one container. Ordered by urgency. */
public enum Verdict {
    MISSING("Soll laufen, läuft nicht", Severity.PROBLEM),
    UNEXPECTED("Pausiert, läuft aber", Severity.WARNING),
    RULE_MISMATCH("Alarmregel weicht ab", Severity.WARNING),
    STALE_RULE("Alarmregel veraltet", Severity.NOTE),
    ONLY_IN_RULE("Nicht im Inventar", Severity.NOTE),
    OK("Stimmt", Severity.OK);

    public enum Severity { PROBLEM, WARNING, NOTE, OK }

    private final String label;
    private final Severity severity;

    Verdict(String label, Severity severity) {
        this.label = label;
        this.severity = severity;
    }

    public String label() {
        return label;
    }

    public Severity severity() {
        return severity;
    }
}
