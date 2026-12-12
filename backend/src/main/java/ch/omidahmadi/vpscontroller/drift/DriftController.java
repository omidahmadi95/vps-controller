package ch.omidahmadi.vpscontroller.drift;

import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class DriftController {

    private static final Logger log = LoggerFactory.getLogger(DriftController.class);

    private final DriftService service;

    public DriftController(DriftService service) {
        this.service = service;
    }

    @GetMapping("/drift")
    public DriftService.DriftReport drift() {
        return service.drift();
    }

    /** No inventory means no intent to compare against: 503, never an empty "all fine" list. */
    @ExceptionHandler(InventoryUnavailableException.class)
    ProblemDetail inventory(InventoryUnavailableException e) {
        log.warn("Inventar nicht verfügbar: {}", e.getMessage());
        ProblemDetail p = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, e.getMessage() + ".");
        p.setTitle("Nicht erreichbar");
        p.setProperty("checkedAt", Instant.now());
        return p;
    }
}
