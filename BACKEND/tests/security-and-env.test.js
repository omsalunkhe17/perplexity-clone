import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import {
    getBackendUrl,
    getClearCookieOptions,
    getCookieOptions,
    validateEnv,
} from "../src/config/env.js";
import { AppError, escapeHtml, sanitizeUrl } from "../src/utils/errors.js";
import { authUser } from "../src/middleware/auth.middleware.js";
import { errorHandler } from "../src/middleware/error.middleware.js";

const ORIGINAL_ENV = { ...process.env };

function resetEnv() {
    for (const key of Object.keys(process.env)) {
        if (!(key in ORIGINAL_ENV)) delete process.env[key];
    }
    Object.assign(process.env, ORIGINAL_ENV);
}

function createMockRes() {
    const res = {
        statusCode: 200,
        body: null,
        headersSent: false,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            this.headersSent = true;
            return this;
        },
    };
    return res;
}

describe("Environment, Security & Error Helpers", () => {
    afterEach(resetEnv);

    it("validateEnv throws when required vars are missing or AI_PROVIDER is invalid", () => {
        delete process.env.MONGODB_URI;
        delete process.env.JWT_SECRET;
        process.env.AI_PROVIDER = "unsupported";

        assert.throws(() => validateEnv(), /Environment validation failed/);
    });

    it("validateEnv accepts valid groq, openai, and ollama configurations", () => {
        process.env.MONGODB_URI = "mongodb://localhost:27017/test";
        process.env.JWT_SECRET = "a".repeat(32);
        process.env.AI_PROVIDER = "groq";
        process.env.GROQ_API_KEY = "test-key";
        assert.equal(validateEnv().provider, "groq");

        process.env.AI_PROVIDER = "openai";
        process.env.OPENAI_API_KEY = "test-key";
        assert.equal(validateEnv().provider, "openai");

        process.env.AI_PROVIDER = "ollama";
        assert.equal(validateEnv().provider, "ollama");
    });

    it("validateEnv validates EMAIL_PROVIDER and checks only active provider variables", () => {
        process.env.MONGODB_URI = "mongodb://localhost:27017/test";
        process.env.JWT_SECRET = "a".repeat(32);
        process.env.AI_PROVIDER = "groq";
        process.env.GROQ_API_KEY = "test-key";
        process.env.TAVILY_API_KEY = "test-key";

        process.env.EMAIL_PROVIDER = "resend";
        process.env.RESEND_API_KEY = "re_test_key";
        process.env.EMAIL_FROM = "onboarding@resend.dev";
        delete process.env.GOOGLE_USER;
        delete process.env.GOOGLE_CLIENT_ID;
        delete process.env.GOOGLE_CLIENT_SECRET;
        delete process.env.GOOGLE_REFRESH_TOKEN;

        const resendResult = validateEnv();
        assert.equal(resendResult.emailProvider, "resend");
        assert.ok(!resendResult.warnings.some((w) => w.includes("Gmail")));

        delete process.env.RESEND_API_KEY;
        const missingResend = validateEnv();
        assert.ok(missingResend.warnings.some((w) => w.includes("RESEND_API_KEY")));

        process.env.EMAIL_PROVIDER = "invalid-email-provider";
        assert.throws(() => validateEnv(), /EMAIL_PROVIDER/);
    });

    it("sanitizeUrl permits only http/https URLs", () => {
        assert.equal(sanitizeUrl("https://react.dev/docs"), "https://react.dev/docs");
        assert.equal(sanitizeUrl("http://example.com/path"), "http://example.com/path");
        assert.equal(sanitizeUrl("javascript:alert(1)"), null);
        assert.equal(sanitizeUrl("data:text/html,<script>alert(1)</script>"), null);
        assert.equal(sanitizeUrl("ftp://example.com"), null);
        assert.equal(sanitizeUrl("not a url"), null);
    });

    it("escapeHtml neutralizes HTML metacharacters", () => {
        assert.equal(
            escapeHtml(`<script>"alert('x')" & y</script>`),
            "&lt;script&gt;&quot;alert(&#39;x&#39;)&quot; &amp; y&lt;/script&gt;"
        );
    });

    it("getBackendUrl strips trailing slashes and /api suffix", () => {
        process.env.BACKEND_URL = "https://perplexity-clone-g3z3.onrender.com/api/";
        assert.equal(getBackendUrl(), "https://perplexity-clone-g3z3.onrender.com");

        process.env.BACKEND_URL = "https://perplexity-clone-g3z3.onrender.com/";
        assert.equal(getBackendUrl(), "https://perplexity-clone-g3z3.onrender.com");
    });

    it("cookie options harden cross-origin cookies in production", () => {
        process.env.NODE_ENV = "development";
        assert.equal(getCookieOptions().secure, false);
        assert.equal(getCookieOptions().sameSite, "lax");

        process.env.NODE_ENV = "production";
        assert.equal(getCookieOptions().secure, true);
        assert.equal(getCookieOptions().sameSite, "none");
        assert.equal(getClearCookieOptions().secure, true);
        assert.equal(getClearCookieOptions().sameSite, "none");
    });

    it("authUser rejects email verification tokens and accepts valid auth tokens", () => {
        process.env.JWT_SECRET = "test-secret-that-is-at-least-32-chars-long";

        const verifyToken = jwt.sign(
            { email: "a@b.com", type: "email_verification" },
            process.env.JWT_SECRET
        );
        const res1 = createMockRes();
        let nextCalled1 = false;
        authUser({ cookies: { token: verifyToken } }, res1, () => {
            nextCalled1 = true;
        });
        assert.equal(nextCalled1, false);
        assert.equal(res1.statusCode, 401);

        const authToken = jwt.sign(
            { id: "507f1f77bcf86cd799439011", username: "tester", type: "auth" },
            process.env.JWT_SECRET
        );
        const req2 = { cookies: { token: authToken } };
        const res2 = createMockRes();
        let nextCalled2 = false;
        authUser(req2, res2, () => {
            nextCalled2 = true;
        });
        assert.equal(nextCalled2, true);
        assert.equal(req2.user.id, "507f1f77bcf86cd799439011");

        // Legacy session token without `type` claim still works if `id` is present.
        const legacyToken = jwt.sign(
            { id: "507f1f77bcf86cd799439011", username: "legacy" },
            process.env.JWT_SECRET
        );
        const res3 = createMockRes();
        let nextCalled3 = false;
        authUser({ cookies: { token: legacyToken } }, res3, () => {
            nextCalled3 = true;
        });
        assert.equal(nextCalled3, true);
    });

    it("errorHandler maps CastError, duplicate keys, AppError, and hides prod 500 internals", () => {
        const resCast = createMockRes();
        errorHandler({ name: "CastError" }, { method: "GET", originalUrl: "/x" }, resCast, () => {});
        assert.equal(resCast.statusCode, 400);
        assert.equal(resCast.body.code, "INVALID_ID");

        const resDup = createMockRes();
        errorHandler({ code: 11000 }, { method: "POST", originalUrl: "/x" }, resDup, () => {});
        assert.equal(resDup.statusCode, 409);

        const resApp = createMockRes();
        errorHandler(
            new AppError("Rate limited", 429, "AI_RATE_LIMITED"),
            { method: "POST", originalUrl: "/x" },
            resApp,
            () => {}
        );
        assert.equal(resApp.statusCode, 429);
        assert.equal(resApp.body.code, "AI_RATE_LIMITED");

        process.env.NODE_ENV = "production";
        const resEmail = createMockRes();
        errorHandler(
            new AppError("Unable to send verification email right now. Please try again later.", 503, "EMAIL_TIMEOUT"),
            { method: "POST", originalUrl: "/api/auth/register" },
            resEmail,
            () => {}
        );
        assert.equal(resEmail.statusCode, 503);
        assert.equal(resEmail.body.code, "EMAIL_TIMEOUT");
        assert.equal(resEmail.body.message, "Unable to send verification email right now. Please try again later.");

        const res500 = createMockRes();
        errorHandler(
            new Error("sensitive internal stack message"),
            { method: "GET", originalUrl: "/x" },
            res500,
            () => {}
        );
        assert.equal(res500.statusCode, 500);
        assert.equal(res500.body.message, "Internal server error");
    });
});
