import { isProduction } from "../config/env.js";
import { AppError } from "../utils/errors.js";

const PUBLIC_5XX_ERROR_CODES = new Set([
    "EMAIL_NOT_CONFIGURED",
    "EMAIL_AUTH_FAILED",
    "EMAIL_OAUTH_EXPIRED",
    "EMAIL_TIMEOUT",
    "EMAIL_SEND_FAILED",
    "EMAIL_PROVIDER_INVALID",
]);

export function notFoundHandler(req, res) {
    res.status(404).json({
        success: false,
        message: "Route not found",
        code: "NOT_FOUND",
    });
}

export function errorHandler(err, req, res, next) {
    if (res.headersSent) {
        return next(err);
    }

    let statusCode = err.statusCode || 500;
    let message = err.message || "Internal server error";
    let code = err.code || "INTERNAL_ERROR";

    if (err.name === "CastError") {
        statusCode = 400;
        message = "Invalid resource identifier";
        code = "INVALID_ID";
    } else if (err.name === "ValidationError") {
        statusCode = 400;
        message = "Validation failed";
        code = "VALIDATION_ERROR";
    } else if (err.code === 11000) {
        statusCode = 409;
        message = "Resource already exists";
        code = "DUPLICATE_RESOURCE";
    } else if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
        statusCode = 401;
        message = "Invalid or expired token";
        code = "INVALID_TOKEN";
    } else if (err.type === "entity.parse.failed") {
        statusCode = 400;
        message = "Invalid JSON payload";
        code = "INVALID_JSON";
    }

    if (statusCode >= 500) {
        console.error(`[error] ${req.method} ${req.originalUrl} -> ${statusCode} ${code}:`, err.name, err.message);
    } else if (statusCode === 403 || statusCode === 409) {
        console.warn(`[warn] ${req.method} ${req.originalUrl} -> ${statusCode} ${code}: ${message}`);
    }

    const canExposeMessage =
        statusCode < 500 ||
        !isProduction() ||
        (err instanceof AppError && PUBLIC_5XX_ERROR_CODES.has(code));

    res.status(statusCode).json({
        success: false,
        message: canExposeMessage ? message : "Internal server error",
        code,
    });
}
