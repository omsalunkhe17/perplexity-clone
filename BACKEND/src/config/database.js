import mongoose from "mongoose";

let listenersRegistered = false;

const connectDB = async () => {
    if (!listenersRegistered) {
        listenersRegistered = true;
        mongoose.connection.on("error", (err) => {
            console.error("[db] connection error:", err.name, err.message);
        });
        mongoose.connection.on("disconnected", () => {
            console.warn("[db] MongoDB disconnected");
        });
        mongoose.connection.on("reconnected", () => {
            console.log("[db] MongoDB reconnected");
        });
    }

    const start = Date.now();
    await mongoose.connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
        maxPoolSize: 10,
        minPoolSize: 1,
    });
    console.log(`[db] MongoDB connected in ${Date.now() - start}ms`);
};

export default connectDB;
