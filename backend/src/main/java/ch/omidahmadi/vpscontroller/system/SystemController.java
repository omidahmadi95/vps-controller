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