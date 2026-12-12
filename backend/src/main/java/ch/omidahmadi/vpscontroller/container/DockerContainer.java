package ch.omidahmadi.vpscontroller.container;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;

/** The fields we read from Docker's {@code GET /containers/json}. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record DockerContainer(
        @JsonProperty("Id") String id,
        @JsonProperty("Names") List<String> names,
        @JsonProperty("Image") String image,
        @JsonProperty("State") String state,
        @JsonProperty("Status") String status,
        @JsonProperty("Labels") Map<String, String> labels) {

    /** Compose writes the project it belongs to here; absent for containers started by hand. */
    private static final String COMPOSE_PROJECT = "com.docker.compose.project";

    /** Only an explicit grouping label counts; a guess from the container name would invent structure. */
    private static final String CATEGORY = "vps-controller.category";

    public String category() {
        if (labels == null) {
            return null;
        }
        String value = labels.get(CATEGORY);
        return "agent".equals(value) || "app".equals(value) ? value : null;
    }

    public String composeProject() {
        if (labels == null) {
            return null;
        }
        String project = labels.get(COMPOSE_PROJECT);
        return project == null || project.isBlank() ? null : project;
    }
}