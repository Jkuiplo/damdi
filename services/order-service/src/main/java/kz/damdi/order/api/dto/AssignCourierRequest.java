package kz.damdi.order.api.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record AssignCourierRequest(@NotNull UUID courierId) {
}
