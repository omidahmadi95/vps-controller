package ch.omidahmadi.vpscontroller.drift;

import java.time.Instant;
import java.util.Map;

/** The intent part of the host inventory: per container, which agent it belongs to and whether it should run. */
public record Inventory(Instant generatedAt, Map<String, Agent> byContainer) {

    public record Agent(String key, String name, boolean enabled) {
    }
}
