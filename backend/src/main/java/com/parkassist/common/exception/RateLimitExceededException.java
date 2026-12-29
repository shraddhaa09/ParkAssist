package com.parkassist.common.exception;

import org.springframework.http.HttpStatus;

public class RateLimitExceededException extends ParkAssistException {
    private final long retryAfterSeconds;

    public RateLimitExceededException(String message) {
        this(message, 60L);
    }

    public RateLimitExceededException(String message, long retryAfterSeconds) {
        super(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMIT_EXCEEDED", message);
        this.retryAfterSeconds = Math.max(1L, retryAfterSeconds);
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
