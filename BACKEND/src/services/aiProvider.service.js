import { ChatGroq } from "@langchain/groq";
import { ChatOpenAI } from "@langchain/openai";
import { ChatOllama } from "@langchain/ollama";
import { getAIProvider, SUPPORTED_AI_PROVIDERS } from "../config/env.js";
import { AppError } from "../utils/errors.js";

const modelCache = new Map();

export function getProviderConfig(providerOverride) {
    const provider = (providerOverride || getAIProvider()).trim().toLowerCase();

    if (!SUPPORTED_AI_PROVIDERS.includes(provider)) {
        throw new AppError(
            `Unsupported AI provider "${provider}". Supported providers: ${SUPPORTED_AI_PROVIDERS.join(", ")}.`,
            400,
            "INVALID_AI_PROVIDER"
        );
    }

    if (provider === "groq") {
        const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
        return {
            provider: "groq",
            model,
            apiKey: process.env.GROQ_API_KEY?.trim() || "",
            cacheKey: `groq:${model}:${process.env.GROQ_API_KEY ? "set" : "unset"}`,
        };
    }

    if (provider === "openai") {
        const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
        return {
            provider: "openai",
            model,
            apiKey: process.env.OPENAI_API_KEY?.trim() || "",
            cacheKey: `openai:${model}:${process.env.OPENAI_API_KEY ? "set" : "unset"}`,
        };
    }

    const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || "http://localhost:11434").replace(/\/+$/, "");
    const model = process.env.OLLAMA_MODEL?.trim() || "llama3.1";
    return {
        provider: "ollama",
        model,
        baseUrl,
        apiKey: process.env.OLLAMA_API_KEY?.trim() || "",
        cacheKey: `ollama:${model}:${baseUrl}`,
    };
}

export function getChatModel(providerOverride) {
    const config = getProviderConfig(providerOverride);

    if (modelCache.has(config.cacheKey)) {
        return { model: modelCache.get(config.cacheKey), provider: config.provider, modelName: config.model };
    }

    let instance;

    if (config.provider === "groq") {
        if (!config.apiKey) {
            throw new AppError(
                "GROQ_API_KEY is not configured. Please set it in the backend environment.",
                503,
                "AI_NOT_CONFIGURED"
            );
        }
        instance = new ChatGroq({
            model: config.model,
            apiKey: config.apiKey,
            temperature: 0.3,
            maxRetries: 0,
        });
    } else if (config.provider === "openai") {
        if (!config.apiKey) {
            throw new AppError(
                "OPENAI_API_KEY is not configured. Please set it in the backend environment.",
                503,
                "AI_NOT_CONFIGURED"
            );
        }
        instance = new ChatOpenAI({
            model: config.model,
            apiKey: config.apiKey,
            temperature: 0.3,
            maxRetries: 1,
        });
    } else {
        const ollamaConfig = {
            model: config.model,
            baseUrl: config.baseUrl,
            temperature: 0.3,
        };
        if (config.apiKey) {
            ollamaConfig.headers = { Authorization: `Bearer ${config.apiKey}` };
        }
        instance = new ChatOllama(ollamaConfig);
    }

    modelCache.set(config.cacheKey, instance);
    return { model: instance, provider: config.provider, modelName: config.model };
}

export function clearModelCache() {
    modelCache.clear();
}

export function classifyProviderError(err, provider = getAIProvider()) {
    if (err instanceof AppError) {
        return err;
    }

    const status = err?.status ?? err?.statusCode ?? err?.response?.status;
    const msg = String(err?.message || "").toLowerCase();
    const label = provider.toUpperCase();

    console.error(`[ai] ${label} provider error:`, {
        status: status || null,
        name: err?.name || "Error",
        reason: String(err?.message || "Unknown error").slice(0, 220),
    });

    if (status === 429 || msg.includes("rate limit") || msg.includes("quota") || msg.includes("too many requests")) {
        return new AppError(
            `${label} rate limit or quota exceeded. Please wait a moment and try again.`,
            429,
            "AI_RATE_LIMITED"
        );
    }

    if (status === 401 || status === 403 || msg.includes("invalid api key") || msg.includes("unauthorized")) {
        return new AppError(
            `${label} authentication failed. Please verify the provider API key on the server.`,
            502,
            "AI_AUTH_FAILED"
        );
    }

    if (msg.includes("econnrefused") || msg.includes("fetch failed")) {
        const hint =
            provider === "ollama"
                ? " Ensure Ollama is running and OLLAMA_BASE_URL is reachable."
                : "";
        return new AppError(
            `Could not connect to AI provider (${label}).${hint}`,
            503,
            "AI_UNAVAILABLE"
        );
    }

    if (status === 404 || msg.includes("model") && msg.includes("not found")) {
        return new AppError(
            `Configured model for ${label} was not found or is unavailable.`,
            502,
            "AI_MODEL_NOT_FOUND"
        );
    }

    if (msg.includes("timeout") || err?.name === "TimeoutError") {
        return new AppError(
            `AI provider (${label}) timed out while generating a response. Please try again.`,
            504,
            "AI_TIMEOUT"
        );
    }

    return new AppError(
        `AI provider (${label}) failed to generate a response. Please try again later.`,
        502,
        "AI_PROVIDER_ERROR"
    );
}
