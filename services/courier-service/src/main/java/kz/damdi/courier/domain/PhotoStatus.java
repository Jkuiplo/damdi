package kz.damdi.courier.domain;

public enum PhotoStatus {
    /** URL handed out; waiting for the upload and the AI check. */
    PENDING,
    VERIFIED,
    REJECTED
}
