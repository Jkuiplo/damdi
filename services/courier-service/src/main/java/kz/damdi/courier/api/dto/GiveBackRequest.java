package kz.damdi.courier.api.dto;

import jakarta.validation.constraints.Size;

/** Why the courier cannot deliver the order (optional, shown to the admin). */
public record GiveBackRequest(@Size(max = 300) String reason) {
}
