package ch.omidahmadi.vpscontroller.drift;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class InventoryReaderTest {

    @TempDir
    Path dir;

    private InventoryReader reader(String yaml) throws Exception {
        Path f = dir.resolve("inventory.yaml");
        Files.writeString(f, yaml);
        return new InventoryReader(f.toString());
    }

    @Test
    void readsIntentAndSkipsAgentsWithoutContainer() throws Exception {
        Inventory inv = reader("""
                metadata:
                  generated: '2026-11-30T12:00:00Z'
                agents:
                  billing:
                    name: Billing Bot
                    enabled: true
                    container: agent-billing
                    model: secret-model-name
                  archive:
                    enabled: false
                    container: agent-archive
                  hostside:
                    enabled: true
                    runtime: host-native
                  broken:
                    name: No flag
                    container: agent-broken
                """).read();

        assertThat(inv.generatedAt()).isEqualTo(Instant.parse("2026-11-30T12:00:00Z"));
        assertThat(inv.byContainer()).containsOnlyKeys("agent-billing", "agent-archive");
        assertThat(inv.byContainer().get("agent-billing")).isEqualTo(new Inventory.Agent("billing", "Billing Bot", true));
        assertThat(inv.byContainer().get("agent-archive")).isEqualTo(new Inventory.Agent("archive", "archive", false));
    }

    @Test
    void unparsableTimestampIsUnknownNotNow() throws Exception {
        assertThat(reader("metadata: {generated: gestern}\nagents: {}\n").read().generatedAt()).isNull();
    }

    @Test
    void missingFileUnconfiguredOrWrongShapeIsUnavailable() throws Exception {
        assertThatThrownBy(() -> new InventoryReader("").read()).isInstanceOf(InventoryUnavailableException.class);
        assertThatThrownBy(() -> new InventoryReader(dir.resolve("nope.yaml").toString()).read())
                .isInstanceOf(InventoryUnavailableException.class);
        assertThatThrownBy(() -> reader("containers: {}\n").read()).isInstanceOf(InventoryUnavailableException.class);
        assertThatThrownBy(() -> reader("agents: [unclosed\n").read()).isInstanceOf(InventoryUnavailableException.class);
    }
}
