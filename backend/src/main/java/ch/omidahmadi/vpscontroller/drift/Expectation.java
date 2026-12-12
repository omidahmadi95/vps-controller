package ch.omidahmadi.vpscontroller.drift;

/** What one source says about a container: it should run, it is deliberately off, or the source does not name it. */
public enum Expectation {
    ACTIVE, PAUSED, NONE
}
