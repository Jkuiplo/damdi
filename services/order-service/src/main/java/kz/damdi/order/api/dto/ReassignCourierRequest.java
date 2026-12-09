package kz.damdi.order.api.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** From courier-service: which courier gets the order, and which admin decided it (for the audit log). */
public record ReassignCourierRequest(@NotNull UUID courierId, @NotNull UUID adminUserId, @Size(max = 300) String reason) {
}
