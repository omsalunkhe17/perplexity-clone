import { createAgent, HumanMessage, SystemMessage } from "langchain";
import { classifyProviderError, getChatModel } from "./aiProvider.service.js";
import { createTavilyExtractTool, createTavilySearchTool } from "./internet.service.js";
import {
    buildContextWindow,
    extractTextFromMessage,
    updateRollingSummary,
} from "./context.service.js";

function buildSystemPrompt(summary = "") {
    const today = new Date().toISOString().slice(0, 10);
    const parts = [
        `You are a precise, helpful AI search and research assistant. Today's date is ${today}.`,
        "",
        "Tool Selection Guidelines:",
        "- Answer general-knowledge, timeless, conceptual, math, and standard coding questions directly WITHOUT calling searchInternet (for example: 'What is React?', 'Explain closures in JS').",
        "- Call searchInternet when the user asks about current events, recent news, latest versions/releases, live prices, schedules, recent changes, or facts that may have changed after your training data.",
        "- Prefer a single focused searchInternet query per turn; only search a second time if the first result clearly missed essential information.",
        "- If a question involves follow-up context, use the conversation context to formulate a clear standalone search query when searching.",
        "",
        "Answer Structure & Citation Guidelines:",
        "- Write clear, well-structured answers using clean Markdown (headings, bullet points, tables, and fenced code blocks where appropriate).",
        "- When you use searchInternet, cite claims inline using ONLY plain ASCII bracketed numbers matching the exact numbered results returned by the tool, such as [1] or [2] (do NOT use 【1†...】 or markdown footnotes).",
        "- NEVER fabricate citations, URLs, source titles, or facts. Only cite numbers returned by searchInternet in this turn.",
        "- If searchInternet returns an error or no results, transparently mention that web search could not be completed and do not invent up-to-date information.",
    ];

    if (summary) {
        parts.push("", "Earlier conversation summary (for context only):", summary);
    }

    return parts.join("\n");
}

function buildAgentTools({ collectedSources, onSources, onSearchStart }) {
    const tools = [
        createTavilySearchTool({
            collectedSources,
            onSources,
            onSearchStart,
        }),
    ];

    if (process.env.ENABLE_TAVILY_EXTRACT === "true") {
        tools.push(createTavilyExtractTool());
    }

    return tools;
}

export async function generateResponse(messages, { chat = null, modelOverride = null, providerOverride = null } = {}) {
    const { model, provider, modelName } = modelOverride
        ? { model: modelOverride, provider: providerOverride || "custom", modelName: "custom" }
        : getChatModel(providerOverride);

    const collectedSources = [];
    const context = buildContextWindow({ chat, allMessages: messages });
    const tools = buildAgentTools({ collectedSources });

    const agent = createAgent({
        model,
        tools,
        systemPrompt: buildSystemPrompt(context.summary),
    });

    try {
        const response = await agent.invoke(
            {
                messages: context.recentMessages,
            },
            { recursionLimit: 8 }
        );

        const lastMessage = response.messages[response.messages.length - 1];
        const content = extractTextFromMessage(lastMessage).trim();

        if (!content) {
            throw new Error("Empty response from AI agent");
        }

        if (chat && context.shouldSummarize && !modelOverride) {
            // Fire-and-forget safe update; errors are caught internally.
            updateRollingSummary({
                chat,
                model,
                messagesToSummarize: context.messagesToSummarize,
                newSummarizedCount: context.newSummarizedCount,
            });
        }

        return {
            content,
            sources: collectedSources,
            provider,
            model: modelName,
        };
    } catch (err) {
        throw classifyProviderError(err, provider);
    }
}

export async function streamResponse(
    messages,
    {
        chat = null,
        signal = undefined,
        onToken,
        onStatus,
        onSources,
        modelOverride = null,
        providerOverride = null,
    } = {}
) {
    const { model, provider, modelName } = modelOverride
        ? { model: modelOverride, provider: providerOverride || "custom", modelName: "custom" }
        : getChatModel(providerOverride);

    const collectedSources = [];
    const context = buildContextWindow({ chat, allMessages: messages });

    const tools = buildAgentTools({
        collectedSources,
        onSearchStart: ({ query }) => {
            if (typeof onStatus === "function") {
                onStatus({ phase: "searching", message: `Searching the web for "${query}"...`, query });
            }
        },
        onSources: (sources) => {
            if (typeof onSources === "function") {
                onSources(sources);
            }
        },
    });

    const agent = createAgent({
        model,
        tools,
        systemPrompt: buildSystemPrompt(context.summary),
    });

    let fullContent = "";

    try {
        if (typeof onStatus === "function") {
            onStatus({ phase: "thinking", message: "Thinking..." });
        }

        const stream = await agent.stream(
            { messages: context.recentMessages },
            {
                streamMode: "messages",
                recursionLimit: 8,
                signal,
            }
        );

        for await (const chunk of stream) {
            if (signal?.aborted) {
                break;
            }

            const [messageChunk, metadata] = Array.isArray(chunk) ? chunk : [chunk, null];
            if (!messageChunk) continue;

            // Skip tool message outputs; only stream assistant model tokens.
            const nodeName = metadata?.langgraph_node || "";
            if (nodeName === "tools") continue;

            const msgType = messageChunk._getType?.() || messageChunk.type || "";
            if (msgType === "tool" || msgType === "human" || msgType === "system") continue;

            if (Array.isArray(messageChunk.tool_call_chunks) && messageChunk.tool_call_chunks.length > 0) {
                continue;
            }

            const text = extractTextFromMessage(messageChunk);
            if (!text) continue;

            fullContent += text;
            if (typeof onToken === "function") {
                onToken(text);
            }
        }

        const trimmed = fullContent.trim();

        if (!signal?.aborted && chat && context.shouldSummarize && !modelOverride && trimmed) {
            updateRollingSummary({
                chat,
                model,
                messagesToSummarize: context.messagesToSummarize,
                newSummarizedCount: context.newSummarizedCount,
            });
        }

        return {
            content: trimmed,
            sources: collectedSources,
            provider,
            model: modelName,
            aborted: Boolean(signal?.aborted),
        };
    } catch (err) {
        if (signal?.aborted || err?.name === "AbortError") {
            return {
                content: fullContent.trim(),
                sources: collectedSources,
                provider,
                model: modelName,
                aborted: true,
            };
        }
        throw classifyProviderError(err, provider);
    }
}

export function cleanGeneratedTitle(rawTitle, fallbackMessage = "") {
    const cleaned = String(rawTitle || "")
        .replace(/^["'`]+|["'`]+$/g, "")
        .replace(/[\r\n]+/g, " ")
        .trim()
        .slice(0, 60);

    if (cleaned) return cleaned;

    const fallback = String(fallbackMessage || "").replace(/\s+/g, " ").trim().slice(0, 40);
    return fallback || "New Chat";
}

export async function generateChatTitle(message, { modelOverride = null, providerOverride = null } = {}) {
    try {
        const { model } = modelOverride
            ? { model: modelOverride }
            : getChatModel(providerOverride);

        const response = await model.invoke([
            new SystemMessage(
                "Generate a concise, clear chat title in 2-5 words based on the user's first message. Return ONLY the title with no quotes, markdown, or trailing punctuation."
            ),
            new HumanMessage(String(message || "").slice(0, 300)),
        ]);

        return cleanGeneratedTitle(extractTextFromMessage(response), message);
    } catch (err) {
        console.warn("[ai] title generation failed, using fallback:", err.message);
        return cleanGeneratedTitle("", message);
    }
}
