package ch.omidahmadi.vpscontroller.container;

import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Turns Docker's raw state + status text into one unambiguous state.
 * Docker reports health and exit codes only inside the free-text {@code Status}
 * ("Up 3 days (unhealthy)", "Exited (1) 2 hours ago"), so they are parsed here.
 */
@Component
public class ContainerStatusMapper {

    private static final Pattern EXIT_CODE = Pattern.compile("^Exited \\((-?\\d+)\\)");

    public ContainerView map(DockerContainer c) {
        String name = displayName(c.names(), c.id());
        String stack = c.composeProject();
        String image = c.image() == null ? "" : c.image();
        String status = c.status() == null ? "" : c.status();
        String state = c.state() == null ? "" : c.state().toLowerCase(Locale.ROOT);

        ContainerView base = switch (state) {
            case "running" -> running(name, image, status, stack);
            case "restarting" -> ContainerView.of(name, image, ContainerState.DEGRADED, "Startet wiederholt neu", stack);
            case "dead" -> ContainerView.of(name, image, ContainerState.DEGRADED, "Container ist tot (dead)", stack);
            case "exited" -> exited(name, image, status, stack);
            case "paused" -> ContainerView.of(name, image, ContainerState.STOPPED, "Pausiert", stack);
            case "created" -> ContainerView.of(name, image, ContainerState.STOPPED, "Erstellt, nie gestartet", stack);
            case "removing" -> ContainerView.of(name, image, ContainerState.UNKNOWN, "Wird entfernt", stack);
            default -> ContainerView.of(name, image, ContainerState.UNKNOWN, "Unbekannter Docker-Zustand: " + (state.isEmpty() ? "leer" : state), stack);
        };
        return base.withCategory(c.category());
    }

    private ContainerView running(String name, String image, String status, String stack) {
        if (status.contains("(unhealthy)")) {
            return ContainerView.of(name, image, ContainerState.DEGRADED, "Health-Check schlägt fehl", stack);
        }
        if (status.contains("(health: starting)")) {
            // Not proven healthy yet: never report it as running.
            return ContainerView.of(name, image, ContainerState.UNKNOWN, "Health-Check läuft noch", stack);
        }
        String detail = status.contains("(healthy)") ? "Health-Check ok" : "Kein Health-Check definiert";
        return ContainerView.of(name, image, ContainerState.RUNNING, detail, stack);
    }

    private ContainerView exited(String name, String image, String status, String stack) {
        Matcher m = EXIT_CODE.matcher(status);
        if (!m.find()) {
            return ContainerView.of(name, image, ContainerState.UNKNOWN, "Beendet, Exit-Code unbekannt", stack);
        }
        int code = Integer.parseInt(m.group(1));
        return switch (code) {
            case 0 -> ContainerView.of(name, image, ContainerState.STOPPED, "Sauber beendet (Exit 0)", stack);
            // 143 = SIGTERM: what a normal `docker stop` sends; not a failure.
            case 143 -> ContainerView.of(name, image, ContainerState.STOPPED, "Gestoppt per SIGTERM (Exit 143)", stack);
            // 137 = SIGKILL: out of memory or a stop that ran into its timeout.
            case 137 -> ContainerView.of(name, image, ContainerState.DEGRADED, "Hart beendet per SIGKILL (Exit 137): OOM oder Stop-Timeout", stack);
            default -> ContainerView.of(name, image, ContainerState.DEGRADED, "Abgestürzt (Exit " + code + ")", stack);
        };
    }

    static String displayName(List<String> names, String id) {
        if (names != null && !names.isEmpty() && names.getFirst() != null && !names.getFirst().isBlank()) {
            String n = names.getFirst();
            return n.startsWith("/") ? n.substring(1) : n;
        }
        return id == null ? "?" : id.substring(0, Math.min(12, id.length()));
    }
}