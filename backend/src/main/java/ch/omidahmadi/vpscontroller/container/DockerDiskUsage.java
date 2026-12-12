package ch.omidahmadi.vpscontroller.container;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/** The fields we read from Docker's {@code GET /system/df}. Sizes Docker could not compute arrive as -1. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record DockerDiskUsage(
        @JsonProperty("Images") List<Image> images,
        @JsonProperty("Volumes") List<Volume> volumes,
        @JsonProperty("ImageUsage") Usage imageUsage,
        @JsonProperty("ContainerUsage") Usage containerUsage,
        @JsonProperty("VolumeUsage") Usage volumeUsage,
        @JsonProperty("BuildCacheUsage") Usage buildCacheUsage) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Usage(@JsonProperty("TotalCount") Long totalCount, @JsonProperty("ActiveCount") Long activeCount,
                        @JsonProperty("TotalSize") Long totalSize, @JsonProperty("Reclaimable") Long reclaimable) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Image(@JsonProperty("Id") String id, @JsonProperty("RepoTags") List<String> repoTags,
                        @JsonProperty("Size") long size, @JsonProperty("SharedSize") long sharedSize,
                        @JsonProperty("Containers") long containers) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Volume(@JsonProperty("Name") String name, @JsonProperty("UsageData") UsageData usageData) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record UsageData(@JsonProperty("Size") long size, @JsonProperty("RefCount") long refCount) {
    }
}
