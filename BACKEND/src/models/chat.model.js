import mongoose from "mongoose";

const chatSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        title: {
            type: String,
            default: "New Chat",
            trim: true,
            maxlength: 100,
        },
        summary: {
            type: String,
            default: "",
        },
        summarizedCount: {
            type: Number,
            default: 0,
            min: 0,
        },
    },
    { timestamps: true }
);

chatSchema.index({ user: 1, updatedAt: -1 });

const chatModel = mongoose.model("Chat", chatSchema);

export default chatModel;
