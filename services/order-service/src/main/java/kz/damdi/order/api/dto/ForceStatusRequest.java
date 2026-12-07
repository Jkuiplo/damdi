package kz.damdi.order.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import kz.damdi.order.domain.OrderStatus;

public record ForceStatusRequest(@NotNull OrderStatus status, @NotBlank @Size(max = 500) String reason) {
}
