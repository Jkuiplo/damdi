package kz.damdi.courier.api.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** Admin: which courier gets the order, and why (written to the audit log). */
public record ReassignRequest(@NotNull UUID courierId, @Size(max = 300) String reason) {
}
