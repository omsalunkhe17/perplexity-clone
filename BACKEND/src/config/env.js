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
        return process.env.BACKEND_URL.trim().replace(/\/+$/, "").replace(/\/api$/i, "");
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

export function getGoogleOAuthConfig() {
    const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || "";
    const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || "";
    const callbackUrl = (
        process.env.GOOGLE_CALLBACK_URL?.trim() ||
        `${getBackendUrl()}/api/auth/google/callback`
    ).replace(/\/+$/, "");

    return { clientId, clientSecret, callbackUrl };
}

export function getOAuthStateCookieOptions() {
    return {
        httpOnly: true,
        secure: isProduction(),
        sameSite: "lax",
        path: "/api/auth/google",
        maxAge: 10 * 60 * 1000,
    };
}

export function getClearOAuthStateCookieOptions() {
    return {
        httpOnly: true,
        secure: isProduction(),
        sameSite: "lax",
        path: "/api/auth/google",
    };
}

export const SUPPORTED_AI_PROVIDERS = ["groq", "openai", "ollama"];
export const SUPPORTED_EMAIL_PROVIDERS = ["gmail", "resend"];

export function getAIProvider() {
    return (process.env.AI_PROVIDER || "groq").trim().toLowerCase();
}

export function getEmailProvider() {
    return (process.env.EMAIL_PROVIDER || "gmail").trim().toLowerCase();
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

    const emailProvider = getEmailProvider();
    if (!SUPPORTED_EMAIL_PROVIDERS.includes(emailProvider)) {
        errors.push(
            `EMAIL_PROVIDER "${emailProvider}" is invalid. Supported values: ${SUPPORTED_EMAIL_PROVIDERS.join(", ")}.`
        );
    } else if (emailProvider === "resend") {
        const missingResendVars = ["RESEND_API_KEY", "EMAIL_FROM"].filter(
            (name) => !process.env[name]?.trim()
        );
        if (missingResendVars.length > 0) {
            warnings.push(
                `EMAIL_PROVIDER is 'resend' but missing variables (${missingResendVars.join(", ")}); email verification sending will fail.`
            );
        }
    } else {
        const requiredMailVars = [
            "GOOGLE_USER",
            "GOOGLE_CLIENT_ID",
            "GOOGLE_CLIENT_SECRET",
            "GOOGLE_REFRESH_TOKEN",
        ];
        const missingMailVars = requiredMailVars.filter((name) => !process.env[name]?.trim());
        if (missingMailVars.length > 0) {
            warnings.push(
                `Gmail OAuth2 variables missing (${missingMailVars.join(", ")}); email verification sending will fail.`
            );
        }
    }

    const googleOAuth = getGoogleOAuthConfig();
    if (!googleOAuth.clientId || !googleOAuth.clientSecret) {
        const missingOAuth = [
            !googleOAuth.clientId ? "GOOGLE_OAUTH_CLIENT_ID" : null,
            !googleOAuth.clientSecret ? "GOOGLE_OAUTH_CLIENT_SECRET" : null,
        ].filter(Boolean);
        warnings.push(
            `Google OAuth Sign-In variables missing (${missingOAuth.join(", ")}); Google login will be unavailable.`
        );
    }

    const frontendUrls = getFrontendUrls();
    const hasHttpsFrontend = frontendUrls.some((url) => url.startsWith("https://"));

    if (isProduction() && !process.env.FRONTEND_URL) {
        warnings.push("FRONTEND_URL is not set in production; CORS defaults to localhost.");
    }
    if (isProduction() && !process.env.BACKEND_URL) {
        warnings.push("BACKEND_URL is not set in production; email verification links will default to localhost.");
    }
    if (!isProduction() && hasHttpsFrontend) {
        warnings.push(
            "FRONTEND_URL uses https:// while NODE_ENV is not 'production'; cross-origin cookies require NODE_ENV=production (Secure + SameSite=None)."
        );
    }

    for (const warning of warnings) {
        console.warn(`[env warning] ${warning}`);
    }

    if (errors.length > 0) {
        throw new Error(`Environment validation failed:\n- ${errors.join("\n- ")}`);
    }

    return { provider, emailProvider, warnings };
}
