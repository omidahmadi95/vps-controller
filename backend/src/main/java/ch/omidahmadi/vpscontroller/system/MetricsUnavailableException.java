package ch.omidahmadi.vpscontroller.system;

/** Prometheus is not configured, not reachable or did not answer usably. */
public class MetricsUnavailableException extends RuntimeException {

    public MetricsUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
