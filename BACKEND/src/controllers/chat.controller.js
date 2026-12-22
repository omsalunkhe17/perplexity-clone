import {
    cleanGeneratedTitle,
    generateResponse,
    generateChatTitle,
    streamResponse,
} from "../services/ai.service.js";
import chatModel from "../models/chat.model.js";
import messageModel from "../models/message.model.js";

function writeSseEvent(res, event, data) {
    if (res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function serializeChat(chat) {
    return {
        _id: chat._id,
        title: chat.title,
        updatedAt: chat.updatedAt,
        createdAt: chat.createdAt,
    };
}

async function resolveOrCreateChat({ chatId, userId, firstMessage, deferTitle = false }) {
    if (chatId) {
        const existing = await chatModel.findOne({ _id: chatId, user: userId });
        return { chat: existing, isNewChat: false };
    }

    const title = deferTitle
        ? cleanGeneratedTitle("", firstMessage)
        : await generateChatTitle(firstMessage);
    const created = await chatModel.create({ user: userId, title });
    return { chat: created, isNewChat: true };
}

export async function sendMessage(req, res) {
    const { message, chat: chatId } = req.body;

    const { chat, isNewChat } = await resolveOrCreateChat({
        chatId,
        userId: req.user.id,
        firstMessage: message,
    });

    if (!chat) {
        return res.status(404).json({
            success: false,
            message: "Chat not found",
        });
    }

    const userMessage = await messageModel.create({
        chat: chat._id,
        content: message,
        role: "user",
    });

    const messages = await messageModel
        .find({ chat: chat._id })
        .sort({ createdAt: 1 })
        .lean();

    const result = await generateResponse(messages, { chat });

    const aiMessage = await messageModel.create({
        chat: chat._id,
        content: result.content,
        role: "ai",
        sources: result.sources || [],
    });

    chat.updatedAt = new Date();
    await chat.save();

    res.status(201).json({
        success: true,
        isNewChat,
        title: chat.title,
        chat: serializeChat(chat),
        userMessage,
        aiMessage,
    });
}

export async function streamMessage(req, res) {
    const { message, chat: chatId } = req.body;

    // Validate ownership or create chat immediately (deferring LLM title generation
    // so streaming starts without waiting for an extra sequential AI call).
    const { chat, isNewChat } = await resolveOrCreateChat({
        chatId,
        userId: req.user.id,
        firstMessage: message,
        deferTitle: true,
    });

    if (!chat) {
        return res.status(404).json({
            success: false,
            message: "Chat not found",
        });
    }

    const titlePromise = isNewChat
        ? generateChatTitle(message).catch(() => chat.title)
        : null;

    const abortController = new AbortController();
    let clientClosed = false;
    let aiMessageSaved = false;

    const handleDisconnect = () => {
        if (!res.writableEnded) {
            clientClosed = true;
            abortController.abort();
        }
    };

    res.on("close", handleDisconnect);

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    // Heartbeat keeps proxies from closing long-running search/generation streams.
    const heartbeat = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) {
            res.write(": ping\n\n");
        }
    }, 15000);

    try {
        const userMessage = await messageModel.create({
            chat: chat._id,
            content: message,
            role: "user",
        });

        writeSseEvent(res, "meta", {
            chat: serializeChat(chat),
            userMessage,
            isNewChat,
        });

        const messages = await messageModel
            .find({ chat: chat._id })
            .sort({ createdAt: 1 });

        const result = await streamResponse(messages, {
            chat,
            signal: abortController.signal,
            onStatus: (status) => writeSseEvent(res, "status", status),
            onSources: (sources) => writeSseEvent(res, "sources", { sources }),
            onToken: (text) => writeSseEvent(res, "token", { text }),
        });

        if (clientClosed || result.aborted) {
            return;
        }

        if (!result.content) {
            writeSseEvent(res, "error", {
                message: "The AI provider returned an empty response. Please try again.",
                code: "EMPTY_RESPONSE",
            });
            return;
        }

        if (!aiMessageSaved) {
            aiMessageSaved = true;

            const refinedTitle = titlePromise ? await titlePromise : null;
            if (refinedTitle && refinedTitle !== chat.title) {
                chat.title = refinedTitle;
            }

            const aiMessage = await messageModel.create({
                chat: chat._id,
                content: result.content,
                role: "ai",
                sources: result.sources || [],
            });

            chat.updatedAt = new Date();
            await chat.save();

            writeSseEvent(res, "done", {
                chat: serializeChat(chat),
                aiMessage,
            });
        }
    } catch (err) {
        const statusCode = err.statusCode || 500;
        if (statusCode >= 500) {
            console.error("[stream] error:", err.code || err.name, err.message);
        }
        writeSseEvent(res, "error", {
            message: err.message || "Failed to generate streaming response.",
            code: err.code || "STREAM_ERROR",
        });
    } finally {
        clearInterval(heartbeat);
        res.off("close", handleDisconnect);
        if (!res.writableEnded) {
            res.end();
        }
    }
}

export async function getChats(req, res) {
    const chats = await chatModel
        .find({ user: req.user.id })
        .sort({ updatedAt: -1 })
        .select("_id title createdAt updatedAt")
        .lean();

    res.status(200).json({
        success: true,
        message: "Chats retrieved successfully",
        chats,
    });
}

export async function getMessages(req, res) {
    const { chatId } = req.params;

    const chat = await chatModel
        .findOne({
            _id: chatId,
            user: req.user.id,
        })
        .select("_id")
        .lean();

    if (!chat) {
        return res.status(404).json({
            success: false,
            message: "Chat not found",
        });
    }

    const messages = await messageModel
        .find({ chat: chatId })
        .sort({ createdAt: 1 })
        .lean();

    res.status(200).json({
        success: true,
        message: "Messages retrieved successfully",
        messages,
    });
}

export async function renameChat(req, res) {
    const { chatId } = req.params;
    const { title } = req.body;

    const chat = await chatModel.findOneAndUpdate(
        { _id: chatId, user: req.user.id },
        { $set: { title } },
        { new: true }
    );

    if (!chat) {
        return res.status(404).json({
            success: false,
            message: "Chat not found",
        });
    }

    res.status(200).json({
        success: true,
        message: "Chat renamed successfully",
        chat: serializeChat(chat),
    });
}

export async function deleteChat(req, res) {
    const { chatId } = req.params;

    const chat = await chatModel.findOneAndDelete({
        _id: chatId,
        user: req.user.id,
    });

    if (!chat) {
        return res.status(404).json({
            success: false,
            message: "Chat not found",
        });
    }

    await messageModel.deleteMany({
        chat: chat._id,
    });

    res.status(200).json({
        success: true,
        message: "Chat deleted successfully",
    });
}
