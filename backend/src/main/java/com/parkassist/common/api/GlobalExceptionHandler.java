package com.parkassist.common.api;

import com.parkassist.common.exception.ParkAssistException;
import com.parkassist.common.exception.RateLimitExceededException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.ObjectError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(ParkAssistException.class)
    public ResponseEntity<ErrorResponse> handleDomainException(ParkAssistException exception) {
        if (exception instanceof com.parkassist.common.exception.CaptchaRequiredException captchaEx) {
            return ResponseEntity.status(captchaEx.getStatus())
                    .body(new ErrorResponse(Instant.now(), captchaEx.getStatus().value(), captchaEx.getCode(), captchaEx.getMessage(), captchaEx.getChallenge()));
        }
        if (exception instanceof RateLimitExceededException rateEx) {
            return ResponseEntity.status(rateEx.getStatus())
                    .header(HttpHeaders.RETRY_AFTER, String.valueOf(rateEx.getRetryAfterSeconds()))
                    .body(new ErrorResponse(Instant.now(), rateEx.getStatus().value(), rateEx.getCode(), rateEx.getMessage()));
        }
        return response(exception.getStatus(), exception.getCode(), exception.getMessage());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationErrors(MethodArgumentNotValidException exception) {
        List<Map<String, String>> details = new ArrayList<>();
        exception.getBindingResult().getFieldErrors().forEach(error ->
                details.add(Map.of(
                        "field", error.getField(),
                        "message", error.getDefaultMessage() != null ? error.getDefaultMessage() : "Invalid value."
                )));
        exception.getBindingResult().getGlobalErrors().forEach((ObjectError error) ->
                details.add(Map.of(
                        "field", "request",
                        "message", error.getDefaultMessage() != null ? error.getDefaultMessage() : "Invalid request."
                )));
        List<Map<String, String>> sortedDetails = details.stream()
                .distinct()
                .sorted(Comparator.comparing((Map<String, String> detail) -> detail.get("field"))
                        .thenComparing(detail -> detail.get("message")))
                .toList();
        return ResponseEntity.badRequest().body(new ErrorResponse(
                Instant.now(), HttpStatus.BAD_REQUEST.value(), "INVALID_REQUEST", "The request is invalid.", sortedDetails));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleUnreadableRequest(HttpMessageNotReadableException exception) {
        return ResponseEntity.badRequest().body(new ErrorResponse(
                Instant.now(),
                HttpStatus.BAD_REQUEST.value(),
                "INVALID_REQUEST",
                "The request is invalid.",
                List.of(Map.of("field", "request", "message", "Malformed JSON or unsupported value."))
        ));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException exception) {
        return response(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "The request contains an invalid value.");
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleIntegrityViolation(DataIntegrityViolationException exception) {
        return response(HttpStatus.CONFLICT, "DATA_CONFLICT", "The request conflicts with existing data.");
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> handleAccessDenied(AccessDeniedException exception) {
        return response(HttpStatus.FORBIDDEN, "FORBIDDEN", "You are not authorized to perform this operation.");
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleUnexpectedException(Exception exception) {
        return response(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "An unexpected server error occurred.");
    }

    private ResponseEntity<ErrorResponse> response(HttpStatus status, String code, String message) {
        return ResponseEntity.status(status).body(new ErrorResponse(Instant.now(), status.value(), code, message));
    }
}
