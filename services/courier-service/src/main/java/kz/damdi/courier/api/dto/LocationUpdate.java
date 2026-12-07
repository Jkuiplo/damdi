package kz.damdi.courier.api.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;

public record LocationUpdate(
    @DecimalMin("-90") @DecimalMax("90") double lat,
    @DecimalMin("-180") @DecimalMax("180") double lng,
    @DecimalMin("0") @DecimalMax("360") Double heading) {
}
