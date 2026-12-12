package ch.omidahmadi.vpscontroller.drift;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;

/**
 * Reads only {@code metadata.generated} and {@code agents.<key>.{name,enabled,container}} from the host inventory,
 * mounted read-only. Everything else in that file (homes, models, images) is never looked at. An agent without a
 * container (host-native) has nothing Docker could confirm, so it is left out.
 */
@Component
public class InventoryReader {

    private final String path;

    public InventoryReader(@Value("${vps.inventory.file:}") String path) {
        this.path = path;
    }

    public Inventory read() {
        if (path.isBlank()) {
            throw new InventoryUnavailableException("Kein Inventar eingerichtet", null);
        }
        Path file = Path.of(path);
        Object root;
        try (InputStream in = Files.newInputStream(file)) {
            root = new Yaml(new SafeConstructor(new LoaderOptions())).load(in);
        } catch (Exception e) {
            throw new InventoryUnavailableException("Inventar nicht lesbar", e);
        }
        if (!(root instanceof Map<?, ?> map) || !(map.get("agents") instanceof Map<?, ?> agents)) {
            throw new InventoryUnavailableException("Inventar ohne Abschnitt agents", null);
        }
        Map<String, Inventory.Agent> byContainer = new LinkedHashMap<>();
        for (Map.Entry<?, ?> e : agents.entrySet()) {
            if (e.getValue() instanceof Map<?, ?> a && a.get("container") instanceof String container
                    && !container.isBlank() && a.get("enabled") instanceof Boolean enabled) {
                String key = String.valueOf(e.getKey());
                String name = a.get("name") instanceof String n && !n.isBlank() ? n : key;
                byContainer.put(container, new Inventory.Agent(key, name, enabled));
            }
        }
        return new Inventory(generated(map), byContainer);
    }

    /** An unreadable timestamp is unknown, not "now": the UI shows the inventory's age as a fact. */
    private static Instant generated(Map<?, ?> root) {
        if (root.get("metadata") instanceof Map<?, ?> meta && meta.get("generated") != null) {
            Object raw = meta.get("generated");
            if (raw instanceof java.util.Date d) {
                return d.toInstant();
            }
            try {
                return OffsetDateTime.parse(String.valueOf(raw)).toInstant();
            } catch (RuntimeException e) {
                return null;
            }
        }
        return null;
    }
}
