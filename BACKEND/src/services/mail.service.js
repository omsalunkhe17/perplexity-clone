import nodemailer from "nodemailer";
import { getEmailProvider, SUPPORTED_EMAIL_PROVIDERS } from "../config/env.js";
import { AppError } from "../utils/errors.js";

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 10000;

let transporter = null;

const REQUIRED_GMAIL_VARS = [
    "GOOGLE_USER",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
];

const REQUIRED_RESEND_VARS = ["RESEND_API_KEY", "EMAIL_FROM"];

function getMissingVars(names) {
    return names.filter((name) => !process.env[name]?.trim());
}

function resolveEmailProvider() {
    const provider = getEmailProvider();
    if (!SUPPORTED_EMAIL_PROVIDERS.includes(provider)) {
        throw new AppError(
            "Email service is misconfigured on the server.",
            500,
            "EMAIL_PROVIDER_INVALID"
        );
    }
    return provider;
}

function classifyGmailError(err) {
    const code = err?.code || "";
    const responseCode = err?.responseCode || null;
    const rawMessage = String(err?.message || "");
    const lower = rawMessage.toLowerCase();

    if (lower.includes("invalid_grant") || lower.includes("token has been expired or revoked")) {
        return {
            code: "EMAIL_OAUTH_EXPIRED",
            hint: "Google OAuth2 refresh token is expired or revoked (if OAuth consent screen is in Testing mode, refresh tokens expire every 7 days). Regenerate GOOGLE_REFRESH_TOKEN or publish the OAuth app.",
            resetTransporter: true,
        };
    }

    if (
        code === "EAUTH" ||
        responseCode === 535 ||
        lower.includes("invalid_client") ||
        lower.includes("unauthorized_client") ||
        lower.includes("invalid credentials")
    ) {
        return {
            code: "EMAIL_AUTH_FAILED",
            hint: "Verify GOOGLE_USER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN in environment variables.",
            resetTransporter: true,
        };
    }

    if (
        code === "ETIMEDOUT" ||
        code === "ECONNECTION" ||
        code === "ESOCKET" ||
        code === "ECONNREFUSED" ||
        lower.includes("timeout")
    ) {
        return {
            code: "EMAIL_TIMEOUT",
            hint: "SMTP connection to Gmail timed out or was refused. Note that some hosting providers restrict outbound SMTP ports (25/465/587).",
            resetTransporter: true,
        };
    }

    return {
        code: "EMAIL_SEND_FAILED",
        hint: "Unexpected email dispatch failure.",
        resetTransporter: false,
    };
}

function logGmailFailure(context, err) {
    const classification = classifyGmailError(err);
    console.error(`[mail] gmail ${context} failed:`, {
        errorCode: classification.code,
        smtpCode: err?.code || null,
        responseCode: err?.responseCode || null,
        command: err?.command || null,
        reason: String(err?.message || "Unknown error").slice(0, 220),
        hint: classification.hint,
    });
    if (classification.resetTransporter) {
        transporter = null;
    }
    return classification;
}

function getGmailTransporter() {
    const missing = getMissingVars(REQUIRED_GMAIL_VARS);
    if (missing.length > 0) {
        console.error(`[mail] gmail missing environment variables: ${missing.join(", ")}`);
        throw new AppError(
            "Email service is not configured on the server.",
            503,
            "EMAIL_NOT_CONFIGURED"
        );
    }

    if (!transporter) {
        transporter = nodemailer.createTransport({
            service: "gmail",
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 15000,
            auth: {
                type: "OAuth2",
                user: process.env.GOOGLE_USER.trim(),
                clientSecret: process.env.GOOGLE_CLIENT_SECRET.trim(),
                refreshToken: process.env.GOOGLE_REFRESH_TOKEN.trim(),
                clientId: process.env.GOOGLE_CLIENT_ID.trim(),
            },
        });
    }

    return transporter;
}

async function verifyGmailTransporter() {
    const missing = getMissingVars(REQUIRED_GMAIL_VARS);
    if (missing.length > 0) {
        console.warn(`[mail] gmail transporter skipped; missing: ${missing.join(", ")}`);
        return false;
    }
    try {
        await getGmailTransporter().verify();
        console.log("[mail] Gmail OAuth2 transporter is ready");
        return true;
    } catch (err) {
        logGmailFailure("transporter verify", err);
        return false;
    }
}

async function sendViaGmail({ to, subject, html, text }) {
    const activeTransporter = getGmailTransporter();

    const mailOptions = {
        from: process.env.GOOGLE_USER.trim(),
        to,
        subject,
        html,
        text,
    };

    try {
        const start = Date.now();
        const details = await activeTransporter.sendMail(mailOptions);
        console.log(
            `[mail] gmail email dispatched in ${Date.now() - start}ms, messageId: ${details.messageId}`
        );
        return { messageId: details.messageId, provider: "gmail" };
    } catch (err) {
        const classification = logGmailFailure("sendMail", err);
        throw new AppError(
            "Unable to send verification email right now. Please try again later.",
            503,
            classification.code
        );
    }
}

function classifyResendHttpStatus(status, errorName = "", errorMessage = "") {
    if (status === 401) {
        return {
            code: "EMAIL_AUTH_FAILED",
            statusCode: 503,
            message: "Unable to send verification email right now. Please try again later.",
            hint: "Verify RESEND_API_KEY is valid and active.",
        };
    }

    if (status === 403) {
        const lower = `${errorName} ${errorMessage}`.toLowerCase();
        const domainHint = lower.includes("domain") || lower.includes("verify") || lower.includes("own email")
            ? "Verify your sending domain in Resend and set EMAIL_FROM to an address on that domain (onboarding@resend.dev only sends to your own Resend account email)."
            : "Verify RESEND_API_KEY permissions and EMAIL_FROM domain verification in Resend.";
        return {
            code: "EMAIL_AUTH_FAILED",
            statusCode: 503,
            message: "Unable to send verification email right now. Please try again later.",
            hint: domainHint,
        };
    }

    if (status === 429) {
        return {
            code: "EMAIL_RATE_LIMITED",
            statusCode: 429,
            message: "Email service is temporarily rate-limited. Please try again shortly.",
            hint: "Resend API rate limit reached.",
        };
    }

    return {
        code: "EMAIL_SEND_FAILED",
        statusCode: 503,
        message: "Unable to send verification email right now. Please try again later.",
        hint: "Unexpected Resend API failure.",
    };
}

function verifyResendConfig() {
    const missing = getMissingVars(REQUIRED_RESEND_VARS);
    if (missing.length > 0) {
        console.warn(`[mail] resend not ready; missing: ${missing.join(", ")}`);
        return false;
    }
    console.log("[mail] Resend HTTPS email provider is configured");
    return true;
}

async function sendViaResend({ to, subject, html, text }) {
    const missing = getMissingVars(REQUIRED_RESEND_VARS);
    if (missing.length > 0) {
        console.error(`[mail] resend missing environment variables: ${missing.join(", ")}`);
        throw new AppError(
            "Email service is not configured on the server.",
            503,
            "EMAIL_NOT_CONFIGURED"
        );
    }

    const apiKey = process.env.RESEND_API_KEY.trim();
    const from = process.env.EMAIL_FROM.trim();
    const start = Date.now();

    let response;
    try {
        response = await fetch(RESEND_API_URL, {
            method: "POST",
            signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                from,
                to: [to],
                subject,
                html,
                text,
            }),
        });
    } catch (err) {
        const isTimeout =
            err?.name === "TimeoutError" ||
            err?.name === "AbortError" ||
            String(err?.message || "").toLowerCase().includes("timeout");
        console.error("[mail] resend request failed:", {
            errorCode: "EMAIL_TIMEOUT",
            reason: isTimeout
                ? `Request timed out after ${RESEND_TIMEOUT_MS}ms`
                : String(err?.message || "Network error").slice(0, 220),
            hint: "Check outbound HTTPS connectivity to api.resend.com.",
        });
        throw new AppError(
            "Unable to send verification email right now. Please try again later.",
            503,
            "EMAIL_TIMEOUT"
        );
    }

    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }

    if (!response.ok) {
        const errorName = typeof data?.name === "string" ? data.name : "";
        const errorMessage = typeof data?.message === "string" ? data.message : "";
        const classification = classifyResendHttpStatus(response.status, errorName, errorMessage);
        console.error("[mail] resend API rejected request:", {
            errorCode: classification.code,
            httpStatus: response.status,
            errorName: errorName || null,
            reason: errorMessage.slice(0, 220) || `HTTP ${response.status}`,
            hint: classification.hint,
        });
        throw new AppError(
            classification.message,
            classification.statusCode,
            classification.code
        );
    }

    const messageId = data?.id || null;
    console.log(
        `[mail] resend email dispatched in ${Date.now() - start}ms, messageId: ${messageId}`
    );
    return { messageId, provider: "resend" };
}

export async function verifyMailTransporter() {
    let provider;
    try {
        provider = resolveEmailProvider();
    } catch (err) {
        console.error("[mail] invalid EMAIL_PROVIDER configuration");
        return false;
    }

    if (provider === "resend") {
        return verifyResendConfig();
    }
    return verifyGmailTransporter();
}

export async function sendEmail({ to, subject, html, text }) {
    const provider = resolveEmailProvider();

    if (provider === "resend") {
        return sendViaResend({ to, subject, html, text });
    }
    return sendViaGmail({ to, subject, html, text });
}
