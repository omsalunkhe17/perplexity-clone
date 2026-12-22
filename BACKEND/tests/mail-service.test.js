import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { sendEmail, verifyMailTransporter } from "../src/services/mail.service.js";
import { getEmailProvider } from "../src/config/env.js";

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

function resetState() {
    globalThis.fetch = ORIGINAL_FETCH;
    for (const key of Object.keys(process.env)) {
        if (!(key in ORIGINAL_ENV)) delete process.env[key];
    }
    Object.assign(process.env, ORIGINAL_ENV);
}

const SAMPLE_EMAIL = {
    to: "recipient@example.com",
    subject: "Verify your email address",
    html: "<p>Verify</p>",
    text: "Verify",
};

describe("Mail Service: Resend HTTPS API & Provider Selection", () => {
    afterEach(resetState);

    it("defaults EMAIL_PROVIDER to gmail when unset", () => {
        delete process.env.EMAIL_PROVIDER;
        assert.equal(getEmailProvider(), "gmail");
    });

    it("sends verification emails via Resend HTTPS API when EMAIL_PROVIDER=resend", async () => {
        process.env.EMAIL_PROVIDER = "resend";
        process.env.RESEND_API_KEY = "re_test_secret_key_123";
        process.env.EMAIL_FROM = "QueryLens <no-reply@example.com>";

        let capturedUrl = null;
        let capturedOptions = null;

        globalThis.fetch = async (url, options) => {
            capturedUrl = url;
            capturedOptions = options;
            return new Response(JSON.stringify({ id: "re_msg_001" }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
            });
        };

        const result = await sendEmail(SAMPLE_EMAIL);

        assert.deepEqual(result, { messageId: "re_msg_001", provider: "resend" });
        assert.equal(capturedUrl, "https://api.resend.com/emails");
        assert.equal(capturedOptions.method, "POST");
        assert.equal(capturedOptions.headers.Authorization, "Bearer re_test_secret_key_123");
        assert.equal(capturedOptions.headers["Content-Type"], "application/json");
        assert.ok(capturedOptions.signal);

        const body = JSON.parse(capturedOptions.body);
        assert.deepEqual(body, {
            from: "QueryLens <no-reply@example.com>",
            to: ["recipient@example.com"],
            subject: "Verify your email address",
            html: "<p>Verify</p>",
            text: "Verify",
        });
    });

    it("verifyMailTransporter checks Resend config without sending an email", async () => {
        process.env.EMAIL_PROVIDER = "resend";
        delete process.env.RESEND_API_KEY;
        delete process.env.EMAIL_FROM;

        let fetchCalled = false;
        globalThis.fetch = async () => {
            fetchCalled = true;
            return new Response("{}", { status: 200 });
        };

        assert.equal(await verifyMailTransporter(), false);
        assert.equal(fetchCalled, false);

        process.env.RESEND_API_KEY = "re_test_key";
        process.env.EMAIL_FROM = "onboarding@resend.dev";
        assert.equal(await verifyMailTransporter(), true);
        assert.equal(fetchCalled, false);
    });

    it("throws EMAIL_NOT_CONFIGURED when RESEND_API_KEY or EMAIL_FROM is missing", async () => {
        process.env.EMAIL_PROVIDER = "resend";
        delete process.env.RESEND_API_KEY;
        process.env.EMAIL_FROM = "onboarding@resend.dev";

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 503 && err.code === "EMAIL_NOT_CONFIGURED"
        );

        process.env.RESEND_API_KEY = "re_test_key";
        delete process.env.EMAIL_FROM;

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 503 && err.code === "EMAIL_NOT_CONFIGURED"
        );
    });

    it("maps Resend 401 and 403 responses to EMAIL_AUTH_FAILED without leaking API key", async () => {
        process.env.EMAIL_PROVIDER = "resend";
        process.env.RESEND_API_KEY = "re_super_secret_should_not_leak";
        process.env.EMAIL_FROM = "onboarding@resend.dev";

        for (const [status, payload] of [
            [401, { name: "invalid_api_key", message: "API key is invalid" }],
            [403, { name: "validation_error", message: "You can only send testing emails to your own email address." }],
        ]) {
            globalThis.fetch = async () =>
                new Response(JSON.stringify(payload), {
                    status,
                    headers: { "Content-Type": "application/json" },
                });

            await assert.rejects(
                () => sendEmail(SAMPLE_EMAIL),
                (err) => {
                    assert.equal(err.statusCode, 503);
                    assert.equal(err.code, "EMAIL_AUTH_FAILED");
                    assert.ok(!err.message.includes("re_super_secret_should_not_leak"));
                    return true;
                }
            );
        }
    });

    it("maps Resend 429 response to EMAIL_RATE_LIMITED (429)", async () => {
        process.env.EMAIL_PROVIDER = "resend";
        process.env.RESEND_API_KEY = "re_test_key";
        process.env.EMAIL_FROM = "onboarding@resend.dev";

        globalThis.fetch = async () =>
            new Response(JSON.stringify({ name: "rate_limit_exceeded", message: "Too many requests" }), {
                status: 429,
                headers: { "Content-Type": "application/json" },
            });

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 429 && err.code === "EMAIL_RATE_LIMITED"
        );
    });

    it("maps Resend timeout and network failures to EMAIL_TIMEOUT (503)", async () => {
        process.env.EMAIL_PROVIDER = "resend";
        process.env.RESEND_API_KEY = "re_test_key";
        process.env.EMAIL_FROM = "onboarding@resend.dev";

        globalThis.fetch = async () => {
            const timeoutErr = new Error("The operation was aborted due to timeout");
            timeoutErr.name = "TimeoutError";
            throw timeoutErr;
        };

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 503 && err.code === "EMAIL_TIMEOUT"
        );

        globalThis.fetch = async () => {
            throw new TypeError("fetch failed");
        };

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 503 && err.code === "EMAIL_TIMEOUT"
        );
    });

    it("does not silently fall back to Gmail when Resend fails", async () => {
        process.env.EMAIL_PROVIDER = "resend";
        process.env.RESEND_API_KEY = "re_test_key";
        process.env.EMAIL_FROM = "onboarding@resend.dev";
        // Gmail vars present to prove no silent fallback happens.
        process.env.GOOGLE_USER = "sender@gmail.com";
        process.env.GOOGLE_CLIENT_ID = "client-id";
        process.env.GOOGLE_CLIENT_SECRET = "client-secret";
        process.env.GOOGLE_REFRESH_TOKEN = "refresh-token";

        globalThis.fetch = async () =>
            new Response(JSON.stringify({ name: "application_error", message: "Server error" }), {
                status: 500,
                headers: { "Content-Type": "application/json" },
            });

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 503 && err.code === "EMAIL_SEND_FAILED"
        );
    });

    it("does not call Resend when EMAIL_PROVIDER=gmail", async () => {
        process.env.EMAIL_PROVIDER = "gmail";
        process.env.RESEND_API_KEY = "re_test_key";
        process.env.EMAIL_FROM = "onboarding@resend.dev";
        delete process.env.GOOGLE_USER;
        delete process.env.GOOGLE_CLIENT_ID;
        delete process.env.GOOGLE_CLIENT_SECRET;
        delete process.env.GOOGLE_REFRESH_TOKEN;

        let fetchCalled = false;
        globalThis.fetch = async () => {
            fetchCalled = true;
            return new Response("{}", { status: 200 });
        };

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 503 && err.code === "EMAIL_NOT_CONFIGURED"
        );
        assert.equal(fetchCalled, false);
    });

    it("rejects unsupported EMAIL_PROVIDER values", async () => {
        process.env.EMAIL_PROVIDER = "postmark";

        await assert.rejects(
            () => sendEmail(SAMPLE_EMAIL),
            (err) => err.statusCode === 500 && err.code === "EMAIL_PROVIDER_INVALID"
        );
        assert.equal(await verifyMailTransporter(), false);
    });
});
