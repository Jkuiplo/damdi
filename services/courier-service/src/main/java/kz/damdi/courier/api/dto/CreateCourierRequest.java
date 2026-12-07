package kz.damdi.courier.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record CreateCourierRequest(@NotNull UUID userId, @NotBlank @Size(max = 120) String name,
                                   @Size(max = 30) String phone, @Size(max = 30) String vehicle) {
}
