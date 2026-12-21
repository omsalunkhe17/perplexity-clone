import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
    classifyProviderError,
    clearModelCache,
    getChatModel,
    getProviderConfig,
} from "../src/services/aiProvider.service.js";
import {
    createTavilySearchTool,
    normalizeTavilyResults,
} from "../src/services/internet.service.js";
import {
    buildContextWindow,
    MAX_RECENT_MESSAGES,
    SUMMARY_TRIGGER_BATCH,
} from "../src/services/context.service.js";
import { cleanGeneratedTitle } from "../src/services/ai.service.js";

const ORIGINAL_ENV = { ...process.env };

function resetEnv() {
    for (const key of Object.keys(process.env)) {
        if (!(key in ORIGINAL_ENV)) delete process.env[key];
    }
    Object.assign(process.env, ORIGINAL_ENV);
    clearModelCache();
}

describe("AI Provider Factory, Tavily Tool & Context Window", () => {
    afterEach(resetEnv);

    it("selects Groq by default with a supported tool-calling model", () => {
        delete process.env.AI_PROVIDER;
        delete process.env.GROQ_MODEL;
        const cfg = getProviderConfig();
        assert.equal(cfg.provider, "groq");
        assert.equal(cfg.model, "openai/gpt-oss-120b");
    });

    it("supports OpenAI and Ollama configuration and rejects missing keys without silent fallback", () => {
        process.env.AI_PROVIDER = "openai";
        delete process.env.OPENAI_API_KEY;
        assert.throws(() => getChatModel(), /OPENAI_API_KEY is not configured/);

        process.env.AI_PROVIDER = "ollama";
        delete process.env.OLLAMA_BASE_URL;
        const cfg = getProviderConfig();
        assert.equal(cfg.provider, "ollama");
        assert.equal(cfg.baseUrl, "http://localhost:11434");

        const ollama = getChatModel();
        assert.equal(ollama.provider, "ollama");

        process.env.AI_PROVIDER = "invalid-provider";
        assert.throws(() => getChatModel(), /Unsupported AI provider/);
    });

    it("classifies provider rate-limit, auth, connection, and timeout errors cleanly", () => {
        assert.equal(classifyProviderError({ status: 429, message: "rate limit" }, "groq").statusCode, 429);
        assert.equal(classifyProviderError({ status: 401, message: "unauthorized" }, "openai").code, "AI_AUTH_FAILED");
        assert.equal(classifyProviderError({ message: "fetch failed ECONNREFUSED" }, "ollama").statusCode, 503);
        assert.equal(classifyProviderError({ name: "TimeoutError", message: "timeout" }, "groq").statusCode, 504);
    });

    it("normalizeTavilyResults deduplicates, filters unsafe URLs, and truncates snippets", () => {
        const longSnippet = "a".repeat(800);
        const normalized = normalizeTavilyResults(
            JSON.stringify({
                results: [
                    { title: "React", url: "https://react.dev", content: longSnippet, score: 0.912345 },
                    { title: "Duplicate", url: "https://react.dev", content: "dup" },
                    { title: "Unsafe", url: "javascript:alert(1)", content: "bad" },
                    { title: "MDN", url: "https://developer.mozilla.org", content: "Docs" },
                ],
            })
        );

        assert.equal(normalized.length, 2);
        assert.equal(normalized[0].url, "https://react.dev/");
        assert.equal(normalized[0].snippet.length, 450);
        assert.equal(normalized[0].score, 0.9123);
        assert.equal(normalized[1].title, "MDN");
    });

    it("createTavilySearchTool tracks canonical citation indices and handles rate limits gracefully", async () => {
        const collected = [];
        let calls = 0;
        const mockSearch = {
            async invoke() {
                calls += 1;
                if (calls === 1) {
                    return {
                        results: [
                            { title: "Source A", url: "https://example.com/a", content: "Alpha info" },
                        ],
                    };
                }
                if (calls === 2) {
                    return {
                        results: [
                            { title: "Source A", url: "https://example.com/a", content: "Alpha again" },
                            { title: "Source B", url: "https://example.com/b", content: "Beta info" },
                        ],
                    };
                }
                const err = new Error("Rate limit exceeded");
                err.status = 429;
                throw err;
            },
        };

        const searchTool = createTavilySearchTool({
            collectedSources: collected,
            searchClient: mockSearch,
        });

        const first = await searchTool.invoke({ query: "first query" });
        assert.match(first, /^\[1\] Source A/m);
        assert.equal(collected.length, 1);

        const second = await searchTool.invoke({ query: "second query" });
        assert.match(second, /\[1\] Source A/);
        assert.match(second, /\[2\] Source B/);
        assert.equal(collected.length, 2);

        const rateLimited = await searchTool.invoke({ query: "third query" });
        assert.match(rateLimited, /SEARCH_RATE_LIMITED/);
    });

    it("buildContextWindow bounds history and triggers rolling summary only after threshold", () => {
        const shortMessages = Array.from({ length: 4 }, (_, i) => ({
            role: i % 2 === 0 ? "user" : "ai",
            content: `msg ${i}`,
        }));
        const shortWin = buildContextWindow({ chat: { summary: "", summarizedCount: 0 }, allMessages: shortMessages });
        assert.equal(shortWin.recentMessages.length, 4);
        assert.equal(shortWin.shouldSummarize, false);

        const total = MAX_RECENT_MESSAGES + SUMMARY_TRIGGER_BATCH;
        const longMessages = Array.from({ length: total }, (_, i) => ({
            role: i % 2 === 0 ? "user" : "ai",
            content: `msg ${i}`,
        }));
        const longWin = buildContextWindow({
            chat: { summary: "Previous memory", summarizedCount: 0 },
            allMessages: longMessages,
        });
        assert.equal(longWin.recentMessages.length, MAX_RECENT_MESSAGES);
        assert.equal(longWin.summary, "Previous memory");
        assert.equal(longWin.shouldSummarize, true);
        assert.equal(longWin.messagesToSummarize.length, SUMMARY_TRIGGER_BATCH);
        assert.equal(longWin.newSummarizedCount, SUMMARY_TRIGGER_BATCH);
    });

    it("cleanGeneratedTitle removes quotes/newlines and provides safe fallback", () => {
        assert.equal(cleanGeneratedTitle(`"React Hooks\nGuide"`, "ignored"), "React Hooks Guide");
        assert.equal(cleanGeneratedTitle("", "How does JWT auth work?"), "How does JWT auth work?");
        assert.equal(cleanGeneratedTitle("", ""), "New Chat");
    });
});
