package kz.damdi.restaurant.audit;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The gateway routes exactly this path to restaurant-service; the rest of /api/admin is order-service. */
@RestController
@RequestMapping("/api/admin/restaurant-audit")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin")
public class AuditController {

    private final AuditService audit;

    public AuditController(AuditService audit) {
        this.audit = audit;
    }

    @GetMapping
    @Operation(summary = "Restaurant and menu audit log, newest first; all filters optional (from/to are days, inclusive)")
    public PageDto<AuditDto> search(@RequestParam(required = false) UUID actorId,
                                    @RequestParam(required = false) AuditAction action,
                                    @RequestParam(required = false) String targetType,
                                    @RequestParam(required = false) UUID targetId,
                                    @RequestParam(required = false) UUID restaurantId,
                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                    @RequestParam(defaultValue = "0") int page,
                                    @RequestParam(defaultValue = "50") int size) {
        return audit.search(actorId, action, targetType, targetId, restaurantId, from, to,
            Math.max(page, 0), Math.max(size, 1));
    }
}
