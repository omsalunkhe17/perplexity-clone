import { TavilySearch, TavilyExtract } from "@langchain/tavily";
import { tool } from "langchain";
import * as z from "zod";
import { sanitizeUrl } from "../utils/errors.js";

const MAX_SNIPPET_LENGTH = 450;
const MAX_EXTRACT_CONTENT_LENGTH = 3000;

let cachedSearchClient = null;
let cachedExtractClient = null;

function getTavilyApiKey() {
    return process.env.TAVILY_API_KEY?.trim() || "";
}

function getTavilySearchClient() {
    const apiKey = getTavilyApiKey();
    if (!apiKey) return null;

    if (!cachedSearchClient || cachedSearchClient.apiKey !== apiKey) {
        cachedSearchClient = {
            apiKey,
            client: new TavilySearch({
                tavilyApiKey: apiKey,
                maxResults: 5,
                searchDepth: "basic",
            }),
        };
    }

    return cachedSearchClient.client;
}

function getTavilyExtractClient() {
    const apiKey = getTavilyApiKey();
    if (!apiKey) return null;

    if (!cachedExtractClient || cachedExtractClient.apiKey !== apiKey) {
        cachedExtractClient = {
            apiKey,
            client: new TavilyExtract({
                tavilyApiKey: apiKey,
                extractDepth: "basic",
            }),
        };
    }

    return cachedExtractClient.client;
}

export function normalizeTavilyResults(rawOutput) {
    let parsed = rawOutput;

    if (typeof rawOutput === "string") {
        try {
            parsed = JSON.parse(rawOutput);
        } catch {
            return [];
        }
    }

    const items = Array.isArray(parsed?.results)
        ? parsed.results
        : Array.isArray(parsed)
          ? parsed
          : [];

    const seen = new Set();
    const sources = [];

    for (const item of items) {
        const safeUrl = sanitizeUrl(item?.url);
        if (!safeUrl || seen.has(safeUrl)) continue;
        seen.add(safeUrl);

        const title = typeof item?.title === "string" ? item.title.trim() : "";
        const rawSnippet =
            typeof item?.content === "string"
                ? item.content
                : typeof item?.snippet === "string"
                  ? item.snippet
                  : "";
        const snippet = rawSnippet.replace(/\s+/g, " ").trim().slice(0, MAX_SNIPPET_LENGTH);
        const score = typeof item?.score === "number" ? Number(item.score.toFixed(4)) : null;

        sources.push({
            title: title || safeUrl,
            url: safeUrl,
            snippet,
            score,
        });
    }

    return sources;
}

function classifyTavilyError(err) {
    const status = err?.status ?? err?.statusCode ?? err?.response?.status;
    const msg = String(err?.message || "").toLowerCase();

    if (status === 429 || msg.includes("rate limit") || msg.includes("quota")) {
        return {
            code: "SEARCH_RATE_LIMITED",
            message: "Web search rate limit exceeded. Do not invent current facts; explain that live search is temporarily rate-limited.",
        };
    }

    if (status === 401 || status === 403 || msg.includes("unauthorized") || msg.includes("api key")) {
        return {
            code: "SEARCH_AUTH_FAILED",
            message: "Web search is unavailable due to an authentication issue. Do not fabricate sources or current facts.",
        };
    }

    return {
        code: "SEARCH_FAILED",
        message: "Web search failed due to a temporary service error. Do not fabricate sources or current facts.",
    };
}

export function formatSourcesForLLM(sources, startIndex = 1) {
    if (!sources.length) {
        return "No relevant web search results were found.";
    }

    return sources
        .map((src, i) => {
            const num = startIndex + i;
            return `[${num}] ${src.title}\nURL: ${src.url}\nSnippet: ${src.snippet || "No snippet available."}`;
        })
        .join("\n\n");
}

export function createTavilySearchTool({ collectedSources = [], onSources, onSearchStart, searchClient } = {}) {
    const seenUrls = new Set(collectedSources.map((s) => s.url));

    return tool(
        async ({ query, topic, timeRange }) => {
            const activeClient = searchClient || getTavilySearchClient();
            if (!activeClient) {
                return "SEARCH_ERROR (SEARCH_NOT_CONFIGURED): TAVILY_API_KEY is not configured. Answer only if you are confident from existing knowledge, and clearly state you could not search the web.";
            }

            if (typeof onSearchStart === "function") {
                onSearchStart({ query });
            }

            try {
                const payload = { query };
                if (topic) payload.topic = topic;
                if (timeRange) payload.timeRange = timeRange;

                const rawResults = await activeClient.invoke(payload);
                const normalized = normalizeTavilyResults(rawResults);

                const newlyAdded = [];
                for (const src of normalized) {
                    if (!seenUrls.has(src.url)) {
                        seenUrls.add(src.url);
                        collectedSources.push(src);
                        newlyAdded.push(src);
                    }
                }

                if (typeof onSources === "function" && newlyAdded.length > 0) {
                    onSources([...collectedSources]);
                }

                if (normalized.length === 0) {
                    return "No relevant web search results were found for this query.";
                }

                // Re-map citations to the canonical 1-based index in collectedSources.
                const indexByUrl = new Map(collectedSources.map((s, idx) => [s.url, idx + 1]));
                return normalized
                    .map((src) => {
                        const num = indexByUrl.get(src.url);
                        return `[${num}] ${src.title}\nURL: ${src.url}\nSnippet: ${src.snippet || "No snippet available."}`;
                    })
                    .join("\n\n");
            } catch (err) {
                const classified = classifyTavilyError(err);
                console.error(`[tavily] ${classified.code}:`, err.message);
                return `SEARCH_ERROR (${classified.code}): ${classified.message}`;
            }
        },
        {
            name: "searchInternet",
            description:
                "Search the web for up-to-date information, news, recent releases, current events, prices, documentation changes, or facts you are uncertain about. Do NOT call this tool for timeless general-knowledge questions or basic programming concepts.",
            schema: z.object({
                query: z.string().min(2).max(300).describe("A focused web search query."),
                topic: z
                    .enum(["general", "news"])
                    .optional()
                    .describe("Use 'news' for breaking or recent news queries, otherwise omit or use 'general'."),
                timeRange: z
                    .enum(["day", "week", "month", "year"])
                    .optional()
                    .describe("Optional freshness filter when the user asks about very recent events."),
            }),
        }
    );
}

/**
 * Optional Tavily Extract tool.
 * Disabled by default (ENABLE_TAVILY_EXTRACT=true) to avoid unnecessary latency and
 * API credit usage when search snippets already provide sufficient answer context.
 */
export function createTavilyExtractTool({ extractClient } = {}) {
    return tool(
        async ({ urls }) => {
            const activeClient = extractClient || getTavilyExtractClient();
            if (!activeClient) {
                return "EXTRACT_ERROR: TAVILY_API_KEY is not configured.";
            }

            const safeUrls = urls.map(sanitizeUrl).filter(Boolean).slice(0, 3);
            if (safeUrls.length === 0) {
                return "EXTRACT_ERROR: No valid http/https URLs provided.";
            }

            try {
                const raw = await activeClient.invoke({ urls: safeUrls });
                let parsed = raw;
                if (typeof raw === "string") {
                    try {
                        parsed = JSON.parse(raw);
                    } catch {
                        return raw.slice(0, MAX_EXTRACT_CONTENT_LENGTH);
                    }
                }
                const results = Array.isArray(parsed?.results) ? parsed.results : [];
                if (results.length === 0) {
                    return "No extractable content was returned for the provided URLs.";
                }
                return results
                    .map((item) => {
                        const url = sanitizeUrl(item?.url) || "";
                        const content = String(item?.rawContent || item?.content || "")
                            .trim()
                            .slice(0, MAX_EXTRACT_CONTENT_LENGTH);
                        return `URL: ${url}\nContent:\n${content}`;
                    })
                    .join("\n\n---\n\n");
            } catch (err) {
                console.error("[tavily extract] failed:", err.message);
                return "EXTRACT_ERROR: Could not extract webpage content right now.";
            }
        },
        {
            name: "extractWebpage",
            description:
                "Extract full text content from 1-3 specific http/https URLs returned by searchInternet when snippets are insufficient.",
            schema: z.object({
                urls: z.array(z.string()).min(1).max(3).describe("URLs to extract content from."),
            }),
        }
    );
}

export async function searchInternet({ query }) {
    const client = getTavilySearchClient();
    if (!client) {
        return { success: false, sources: [], error: "TAVILY_API_KEY is not configured." };
    }
    try {
        const raw = await client.invoke({ query });
        const sources = normalizeTavilyResults(raw);
        return { success: true, sources };
    } catch (err) {
        const classified = classifyTavilyError(err);
        return { success: false, sources: [], error: classified.message, code: classified.code };
    }
}
