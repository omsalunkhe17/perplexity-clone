export function isProduction() {
    return process.env.NODE_ENV === "production";
}

export function getFrontendUrls() {
    const raw = process.env.FRONTEND_URL || "http://localhost:5173";
    return raw
        .split(",")
        .map((url) => url.trim().replace(/\/+$/, ""))
        .filter(Boolean);
}

export function getPrimaryFrontendUrl() {
    return getFrontendUrls()[0] || "http://localhost:5173";
}

export function getBackendUrl() {
    if (process.env.BACKEND_URL) {
        return process.env.BACKEND_URL.trim().replace(/\/+$/, "");
    }
    const port = process.env.PORT || 3000;
    return `http://localhost:${port}`;
}

export function getCookieOptions() {
    const prod = isProduction();
    return {
        httpOnly: true,
        secure: prod,
        sameSite: prod ? "none" : "lax",
        path: "/",
        maxAge: 7 * 24 * 60 * 60 * 1000,
    };
}

export function getClearCookieOptions() {
    const prod = isProduction();
    return {
        httpOnly: true,
        secure: prod,
        sameSite: prod ? "none" : "lax",
        path: "/",
    };
}

export const SUPPORTED_AI_PROVIDERS = ["groq", "openai", "ollama"];

export function getAIProvider() {
    return (process.env.AI_PROVIDER || "groq").trim().toLowerCase();
}

export function validateEnv() {
    const errors = [];
    const warnings = [];

    if (!process.env.MONGODB_URI) {
        errors.push("MONGODB_URI is required.");
    }

    if (!process.env.JWT_SECRET) {
        errors.push("JWT_SECRET is required.");
    } else if (process.env.JWT_SECRET.length < 32) {
        const msg = "JWT_SECRET should be at least 32 characters long.";
        if (isProduction()) {
            errors.push(msg);
        } else {
            warnings.push(msg);
        }
    }

    const provider = getAIProvider();
    if (!SUPPORTED_AI_PROVIDERS.includes(provider)) {
        errors.push(
            `AI_PROVIDER "${provider}" is invalid. Supported values: ${SUPPORTED_AI_PROVIDERS.join(", ")}.`
        );
    } else if (provider === "groq" && !process.env.GROQ_API_KEY) {
        warnings.push("AI_PROVIDER is 'groq' but GROQ_API_KEY is not set.");
    } else if (provider === "openai" && !process.env.OPENAI_API_KEY) {
        warnings.push("AI_PROVIDER is 'openai' but OPENAI_API_KEY is not set.");
    } else if (provider === "ollama" && !process.env.OLLAMA_BASE_URL) {
        warnings.push(
            "AI_PROVIDER is 'ollama' and OLLAMA_BASE_URL is not set; defaulting to http://localhost:11434."
        );
    }

    if (!process.env.TAVILY_API_KEY) {
        warnings.push("TAVILY_API_KEY is not set; web search tool will be unavailable.");
    }

    const hasMailConfig =
        process.env.GOOGLE_USER &&
        process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        process.env.GOOGLE_REFRESH_TOKEN;
    if (!hasMailConfig) {
        warnings.push(
            "Gmail OAuth2 environment variables are incomplete; email verification sending will fail."
        );
    }

    if (isProduction() && !process.env.FRONTEND_URL) {
        warnings.push("FRONTEND_URL is not set in production; CORS defaults to localhost.");
    }

    for (const warning of warnings) {
        console.warn(`[env warning] ${warning}`);
    }

    if (errors.length > 0) {
        throw new Error(`Environment validation failed:\n- ${errors.join("\n- ")}`);
    }

    return { provider, warnings };
}
