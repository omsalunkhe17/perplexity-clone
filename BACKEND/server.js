import "dotenv/config";
import http from "http";
import mongoose from "mongoose";
import app from "./src/app.js";
import connectDB from "./src/config/database.js";
import { validateEnv } from "./src/config/env.js";
import { verifyMailTransporter } from "./src/services/mail.service.js";

const PORT = process.env.PORT || 3000;

async function startServer() {
    validateEnv();
    await connectDB();

    const httpServer = http.createServer(app);

    httpServer.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });

    // Verify mail transporter non-blockingly after startup.
    verifyMailTransporter();

    const shutdown = (signal) => {
        console.log(`${signal} received, shutting down gracefully...`);
        httpServer.close(async () => {
            await mongoose.connection.close();
            process.exit(0);
        });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((err) => {
    console.error("Failed to start server:", err.message);
    process.exit(1);
});
