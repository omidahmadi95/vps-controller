package ch.omidahmadi.vpscontroller.check;

/**
 * Where in the chain a failed probe points. Only what the status code or the probe's own error class proves:
 * a 502 says the proxy answered and the service behind it did not, a 52x is Cloudflare's own page. Anything else
 * gets no hint rather than a guess.
 */
final class FailureHint {

    private FailureHint() {
    }

    static String of(Integer status, String error) {
        if (status != null) {
            return switch (status) {
                case 401, 403 -> "Zugriff verweigert";
                case 404 -> "Adresse nicht gefunden";
                case 429 -> "Zu viele Anfragen";
                case 500 -> "Dienst meldet einen Fehler";
                case 502, 504 -> "Proxy erreicht den Dienst dahinter nicht";
                case 503 -> "Dienst nicht verfügbar";
                case 520, 521, 522, 523, 524, 530 -> "Cloudflare erreicht den Server nicht";
                case 525, 526 -> "TLS zwischen Cloudflare und Server gescheitert";
                default -> null;
            };
        }
        if (error == null) {
            return null;
        }
        if (error.startsWith("Zeitüberschreitung")) {
            return "Keine Antwort innerhalb der Frist";
        }
        if (error.contains("UnresolvedAddressException")) {
            return "Name lässt sich nicht auflösen";
        }
        return error.startsWith("Keine Verbindung") ? "Verbindung nicht aufgebaut" : null;
    }
}
