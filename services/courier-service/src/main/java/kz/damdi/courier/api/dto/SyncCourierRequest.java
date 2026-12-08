package kz.damdi.courier.api.dto;

import jakarta.validation.constraints.Size;

/**
 * order-service keeps the login (users table); this copy of name/phone is what customers see
 * while tracking. Null fields are left unchanged. active=false is sent when the user is blocked.
 */
public record SyncCourierRequest(@Size(max = 120) String name, @Size(max = 30) String phone, Boolean active) {
}
