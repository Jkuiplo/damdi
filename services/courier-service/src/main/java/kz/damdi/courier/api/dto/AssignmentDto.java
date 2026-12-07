package kz.damdi.courier.api.dto;

import java.time.Instant;
import java.util.UUID;
import kz.damdi.courier.domain.Assignment;

public record AssignmentDto(UUID orderId, UUID courierId, Instant assignedAt) {

    public static AssignmentDto from(Assignment a) {
        return new AssignmentDto(a.getOrderId(), a.getCourierId(), a.getAssignedAt());
    }
}
