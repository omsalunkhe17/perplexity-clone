import mongoose from "mongoose";

const sourceSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            trim: true,
            default: "",
        },
        url: {
            type: String,
            trim: true,
            required: true,
        },
        snippet: {
            type: String,
            default: "",
        },
        score: {
            type: Number,
            default: null,
        },
    },
    { _id: false }
);

const messageSchema = new mongoose.Schema(
    {
        chat: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Chat",
            required: true,
        },
        content: {
            type: String,
            required: true,
        },
        role: {
            type: String,
            enum: ["user", "ai"],
            required: true,
        },
        sources: {
            type: [sourceSchema],
            default: [],
        },
    },
    { timestamps: true }
);

messageSchema.index({ chat: 1, createdAt: 1 });

const messageModel = mongoose.model("Message", messageSchema);

export default messageModel;
