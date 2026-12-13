package ch.omidahmadi.vpscontroller.system;

import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class SystemController {

    private static final Logger log = LoggerFactory.getLogger(SystemController.class);

    private final SystemService service;

    public SystemController(SystemService service) {
        this.service = service;
    }

    @GetMapping("/system")
    public SystemService.SystemReport system(@RequestParam(required = false) String range) {
        if (range == null) {
            return service.system();
        }
        if (!java.util.List.of("1h", "6h", "24h", "7d").contains(range)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ungültiger Zeitraum");
        }
        return service.system(range);
    }

    @GetMapping("/filesystems")
    public SystemService.FilesystemReport filesystems() {
        return service.filesystems();
    }

    /** Directory sizes from the host scan; one level per request, the path as the scan wrote it. */
    @GetMapping("/directories")
    public Directories.DirectoryReport directories(@RequestParam(required = false) String path) {
        return service.directories(path);
    }

    /** No scan at all is 503 (nothing to show), an unknown path 404. */
    @ExceptionHandler(java.util.NoSuchElementException.class)
    ProblemDetail noDirectory(java.util.NoSuchElementException e) {
        boolean none = e.getMessage() != null && e.getMessage().startsWith("Keine");
        ProblemDetail p = ProblemDetail.forStatusAndDetail(none ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.NOT_FOUND,
                e.getMessage() + ".");
        p.setTitle(none ? "Nicht erreichbar" : "Nicht gefunden");
        p.setProperty("checkedAt", Instant.now());
        return p;
    }

    /** 503 with a fixed text: the cause may name the internal Prometheus URL, so it goes to the log only. */
    @ExceptionHandler(MetricsUnavailableException.class)
    ProblemDetail unavailable(MetricsUnavailableException e) {
        log.warn("Systemwerte nicht verfügbar: {}", e.getMessage());
        ProblemDetail p = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, "Systemwerte sind gerade nicht verfügbar.");
        p.setTitle("Nicht erreichbar");
        p.setProperty("checkedAt", Instant.now());
        return p;
    }
}