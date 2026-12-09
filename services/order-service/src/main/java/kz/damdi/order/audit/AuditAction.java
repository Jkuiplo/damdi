package kz.damdi.order.audit;

/** Everything that is written to the audit log. Stored by name, so only ever add to this list. */
public enum AuditAction {
    // an admin managing users
    USER_CREATED,
    USER_UPDATED,
    USER_BLOCKED,
    USER_UNBLOCKED,
    PASSWORD_RESET,
    // a user's own account
    PROFILE_UPDATED,
    PASSWORD_CHANGED,
    ACCOUNT_LOCKED,      // by the system, after too many wrong passwords
    // orders (the normal kitchen/courier steps are in order_status_history instead)
    ORDER_CANCELLED,
    ORDER_FORCE_STATUS,
    ORDER_COURIER_REASSIGNED,
    // partner requests from the landing page (an admin handling them)
    PARTNER_REQUEST_STATUS_CHANGED
}
