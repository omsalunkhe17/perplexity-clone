import nodemailer from "nodemailer";
import { AppError } from "../utils/errors.js";

let transporter = null;

function hasMailConfig() {
    return Boolean(
        process.env.GOOGLE_USER &&
        process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        process.env.GOOGLE_REFRESH_TOKEN
    );
}

function getTransporter() {
    if (!hasMailConfig()) {
        throw new AppError(
            "Email service is not configured on the server.",
            503,
            "EMAIL_NOT_CONFIGURED"
        );
    }

    if (!transporter) {
        transporter = nodemailer.createTransport({
            service: "gmail",
            auth: {
                type: "OAuth2",
                user: process.env.GOOGLE_USER,
                clientSecret: process.env.GOOGLE_CLIENT_SECRET,
                refreshToken: process.env.GOOGLE_REFRESH_TOKEN,
                clientId: process.env.GOOGLE_CLIENT_ID,
            },
        });
    }

    return transporter;
}

export async function verifyMailTransporter() {
    if (!hasMailConfig()) return false;
    try {
        await getTransporter().verify();
        console.log("Email transporter is ready");
        return true;
    } catch (err) {
        console.error("Email transporter verification failed:", err.message);
        return false;
    }
}

export async function sendEmail({ to, subject, html, text }) {
    const activeTransporter = getTransporter();

    const mailOptions = {
        from: process.env.GOOGLE_USER,
        to,
        subject,
        html,
        text,
    };

    try {
        const details = await activeTransporter.sendMail(mailOptions);
        console.log("Verification email dispatched, messageId:", details.messageId);
        return { messageId: details.messageId };
    } catch (err) {
        console.error("Failed to send email:", err.message);
        throw new AppError(
            "Unable to send verification email right now. Please try again later.",
            503,
            "EMAIL_SEND_FAILED"
        );
    }
}
