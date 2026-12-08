package kz.damdi.order.api;

import org.springframework.http.HttpStatus;

/**
 * Another of our services did not answer (503). A class of its own so a transaction that
 * keeps its changes on other ApiExceptions (AuthService.changePassword) still rolls back here:
 * a change that the other service did not get must not be half-applied.
 */
public class ServiceUnavailableException extends ApiException {

    public ServiceUnavailableException(String message) {
        super(HttpStatus.SERVICE_UNAVAILABLE, message);
    }
}
