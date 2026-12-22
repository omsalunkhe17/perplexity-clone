import crypto from "crypto";
import { OAuth2Client } from "google-auth-library";
import { getGoogleOAuthConfig } from "../config/env.js";
import { AppError, sanitizeUrl } from "../utils/errors.js";

const OAUTH_SCOPES = ["openid", "email", "profile"];

export function isGoogleOAuthConfigured() {
    const { clientId, clientSecret } = getGoogleOAuthConfig();
    return Boolean(clientId && clientSecret);
}

function createOAuthClient() {
    const { clientId, clientSecret, callbackUrl } = getGoogleOAuthConfig();
    if (!clientId || !clientSecret) {
        throw new AppError(
            "Google Sign-In is not configured on the server.",
            503,
            "GOOGLE_OAUTH_NOT_CONFIGURED"
        );
    }
    return new OAuth2Client(clientId, clientSecret, callbackUrl);
}

export function generateOAuthState() {
    return crypto.randomBytes(32).toString("hex");
}

export function verifyOAuthState(receivedState, cookieState) {
    if (
        typeof receivedState !== "string" ||
        typeof cookieState !== "string" ||
        !receivedState ||
        !cookieState
    ) {
        return false;
    }

    const receivedBuf = Buffer.from(receivedState, "utf8");
    const cookieBuf = Buffer.from(cookieState, "utf8");

    if (receivedBuf.length !== cookieBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(receivedBuf, cookieBuf);
}

export function buildGoogleAuthUrl(state) {
    const client = createOAuthClient();
    return client.generateAuthUrl({
        access_type: "online",
        scope: OAUTH_SCOPES,
        state,
        prompt: "select_account",
    });
}

export async function exchangeCodeAndVerifyIdToken(code) {
    const { clientId } = getGoogleOAuthConfig();
    const client = createOAuthClient();

    const { tokens } = await client.getToken(code);
    if (!tokens?.id_token) {
        throw new AppError(
            "Google did not return an ID token.",
            401,
            "GOOGLE_ID_TOKEN_MISSING"
        );
    }

    const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: clientId,
    });

    const payload = ticket.getPayload();
    if (!payload?.sub || !payload?.email) {
        throw new AppError(
            "Google profile is missing required identity fields.",
            401,
            "GOOGLE_PROFILE_INCOMPLETE"
        );
    }

    if (payload.email_verified !== true) {
        throw new AppError(
            "Your Google email address is not verified.",
            403,
            "GOOGLE_EMAIL_NOT_VERIFIED"
        );
    }

    return {
        googleId: String(payload.sub),
        email: String(payload.email).trim().toLowerCase(),
        name: typeof payload.name === "string" ? payload.name.trim() : "",
        emailVerified: true,
        avatar: sanitizeUrl(payload.picture) || "",
    };
}

export function sanitizeUsernameBase(name, email) {
    const emailPrefix = typeof email === "string" ? email.split("@")[0] : "";
    const raw = (name || emailPrefix || "user")
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .replace(/_+/g, "_");

    const trimmed = raw.slice(0, 22);
    if (trimmed.length >= 3) {
        return trimmed;
    }
    return `${trimmed || "user"}_${crypto.randomBytes(2).toString("hex")}`.slice(0, 22);
}

export async function generateUniqueUsername({ name, email, findUserByUsername }) {
    const base = sanitizeUsernameBase(name, email);

    const baseTaken = await findUserByUsername(base);
    if (!baseTaken) {
        return base;
    }

    for (let attempt = 0; attempt < 8; attempt += 1) {
        const suffix = `_${crypto.randomBytes(2).toString("hex")}`;
        const candidate = `${base.slice(0, 30 - suffix.length)}${suffix}`;
        const taken = await findUserByUsername(candidate);
        if (!taken) {
            return candidate;
        }
    }

    return `user_${crypto.randomBytes(4).toString("hex")}`;
}
