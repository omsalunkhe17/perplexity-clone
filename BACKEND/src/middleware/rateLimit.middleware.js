import { rateLimit } from "express-rate-limit";

const makeHandler = (message) => (req, res) => {
    res.status(429).json({
        success: false,
        message,
        code: "RATE_LIMITED",
    });
};

export const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: makeHandler("Too many requests. Please slow down and try again."),
});

export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 25,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: makeHandler("Too many authentication attempts. Please try again in 15 minutes."),
});

export const resendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: makeHandler("Too many verification email requests. Please wait before trying again."),
});

export const chatLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 25,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: makeHandler("Too many chat requests. Please wait a moment and try again."),
});
