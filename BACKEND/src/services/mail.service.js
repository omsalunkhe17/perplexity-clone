import nodemailer from "nodemailer";
import { AppError } from "../utils/errors.js";

let transporter = null;

const REQUIRED_MAIL_VARS = [
    "GOOGLE_USER",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
];

function getMissingMailVars() {
    return REQUIRED_MAIL_VARS.filter((name) => !process.env[name]?.trim());
}

function classifyMailError(err) {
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

function logMailFailure(context, err) {
    const classification = classifyMailError(err);
    console.error(`[mail] ${context} failed:`, {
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

function getTransporter() {
    const missing = getMissingMailVars();
    if (missing.length > 0) {
        console.error(`[mail] missing environment variables: ${missing.join(", ")}`);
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

export async function verifyMailTransporter() {
    const missing = getMissingMailVars();
    if (missing.length > 0) {
        console.warn(`[mail] transporter skipped; missing: ${missing.join(", ")}`);
        return false;
    }
    try {
        await getTransporter().verify();
        console.log("[mail] Gmail OAuth2 transporter is ready");
        return true;
    } catch (err) {
        logMailFailure("transporter verify", err);
        return false;
    }
}

export async function sendEmail({ to, subject, html, text }) {
    const activeTransporter = getTransporter();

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
        console.log(`[mail] email dispatched in ${Date.now() - start}ms, messageId: ${details.messageId}`);
        return { messageId: details.messageId };
    } catch (err) {
        const classification = logMailFailure("sendMail", err);
        throw new AppError(
            "Unable to send verification email right now. Please try again later.",
            503,
            classification.code
        );
    }
}
