import { AIMessage, HumanMessage, SystemMessage } from "langchain";

export const MAX_RECENT_MESSAGES = 8;
export const SUMMARY_TRIGGER_BATCH = 6;

/**
 * Selects a bounded recent message window and prepares any existing rolling summary
 * so the full conversation history is never sent to the LLM on every request.
 */
export function buildContextWindow({ chat, allMessages }) {
    const safeMessages = Array.isArray(allMessages) ? allMessages : [];
    const total = safeMessages.length;
    const recentStartIndex = Math.max(0, total - MAX_RECENT_MESSAGES);
    const recentRawMessages = safeMessages.slice(recentStartIndex);

    const langchainMessages = recentRawMessages
        .filter((msg) => msg && typeof msg.content === "string" && msg.content.trim().length > 0)
        .map((msg) => (msg.role === "user" ? new HumanMessage(msg.content) : new AIMessage(msg.content)));

    const previousSummarizedCount = Math.max(0, Number(chat?.summarizedCount) || 0);
    const unsummarizedOlderCount = recentStartIndex - previousSummarizedCount;
    const shouldSummarize = unsummarizedOlderCount >= SUMMARY_TRIGGER_BATCH;

    const messagesToSummarize = shouldSummarize
        ? safeMessages.slice(previousSummarizedCount, recentStartIndex)
        : [];

    return {
        summary: typeof chat?.summary === "string" ? chat.summary.trim() : "",
        recentMessages: langchainMessages,
        shouldSummarize,
        messagesToSummarize,
        newSummarizedCount: shouldSummarize ? recentStartIndex : previousSummarizedCount,
    };
}

/**
 * Condenses aged-out messages into a compact rolling summary.
 * Designed to fail gracefully so summarization never breaks a chat response.
 */
export async function updateRollingSummary({ chat, model, messagesToSummarize, newSummarizedCount }) {
    if (!chat || !model || !Array.isArray(messagesToSummarize) || messagesToSummarize.length === 0) {
        return null;
    }

    const transcript = messagesToSummarize
        .map((msg) => `${msg.role === "user" ? "User" : "Assistant"}: ${String(msg.content).slice(0, 600)}`)
        .join("\n");

    const existingSummary = typeof chat.summary === "string" ? chat.summary.trim() : "";

    try {
        const response = await model.invoke([
            new SystemMessage(
                "You summarize earlier conversation turns into a concise, factual rolling memory under 150 words. Preserve key user goals, facts, decisions, names, and technical context. Do not add fluff or headings."
            ),
            new HumanMessage(
                existingSummary
                    ? `Previous summary:\n${existingSummary}\n\nNew older messages to fold in:\n${transcript}\n\nReturn the updated summary:`
                    : `Conversation messages to summarize:\n${transcript}\n\nReturn a concise summary:`
            ),
        ]);

        const nextSummary = extractTextFromMessage(response).trim().slice(0, 1200);
        if (!nextSummary) return null;

        chat.summary = nextSummary;
        chat.summarizedCount = newSummarizedCount;
        await chat.save();

        return nextSummary;
    } catch (err) {
        console.warn("[context] rolling summary update skipped:", err.message);
        return null;
    }
}

export function extractTextFromMessage(message) {
    if (!message) return "";
    if (typeof message.content === "string") return message.content;
    if (Array.isArray(message.content)) {
        return message.content
            .map((part) => {
                if (typeof part === "string") return part;
                if (part && typeof part.text === "string") return part.text;
                return "";
            })
            .join("");
    }
    if (typeof message.text === "string") return message.text;
    return "";
}
