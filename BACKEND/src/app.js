import express from "express";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import authRouter from "./routes/auth.routes.js";
import chatRouter from "./routes/chat.routes.js";
import { getFrontendUrls, isProduction } from "./config/env.js";
import { apiLimiter } from "./middleware/rateLimit.middleware.js";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware.js";
import { AppError } from "./utils/errors.js";

const app = express();

// Prevent stale 304 Not Modified responses on dynamic API endpoints.
app.set("etag", false);

if (isProduction()) {
    app.set("trust proxy", 1);
}

const allowedOrigins = new Set(getFrontendUrls());

app.use(helmet());
app.use(
    cors({
        origin(origin, callback) {
            if (!origin || allowedOrigins.has(origin)) {
                return callback(null, true);
            }
            console.warn(`[cors] rejected origin: ${origin}`);
            return callback(new AppError("Not allowed by CORS", 403, "CORS_FORBIDDEN"));
        },
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    })
);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());
app.use(morgan(isProduction() ? "combined" : "dev"));

const noCacheApi = (req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    next();
};

const buildHealthPayload = () => {
    const dbState = mongoose.connection.readyState;
    const dbStatus = dbState === 1 ? "connected" : dbState === 2 ? "connecting" : "disconnected";
    return {
        status: dbState === 1 ? "ok" : "degraded",
        message: "Server is running",
        database: dbStatus,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
    };
};

// Health checks
app.get("/", noCacheApi, (req, res) => {
    res.json(buildHealthPayload());
});

app.get("/api/health", noCacheApi, (req, res) => {
    const payload = buildHealthPayload();
    res.status(payload.status === "ok" ? 200 : 503).json(payload);
});

app.use("/api", noCacheApi, apiLimiter);
app.use("/api/auth", authRouter);
app.use("/api/chats", chatRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
