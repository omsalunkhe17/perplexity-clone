import { describe, it, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import { OAuth2Client } from "google-auth-library";
import app from "../src/app.js";
import userModel from "../src/models/user.model.js";
import {
    generateOAuthState,
    generateUniqueUsername,
    sanitizeUsernameBase,
    verifyOAuthState,
} from "../src/services/googleAuth.service.js";

const SECRET = "google-oauth-test-secret-minimum-32-chars";
const FRONTEND = "https://perplexity-clone-zeta.vercel.app";
const BACKEND = "https://perplexity-clone-g3z3.onrender.com";

let server;
let baseUrl;
let originals;

function extractCookieValue(setCookieHeader, name) {
    if (!setCookieHeader) return null;
    const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
    return match ? match[1] : null;
}

async function getRaw(path, { cookie } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(`${baseUrl}${path}`, { headers, redirect: "manual" });
    return {
        status: res.status,
        location: res.headers.get("location") || "",
        setCookie: res.headers.get("set-cookie") || "",
        setCookies: res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie") || ""],
    };
}

describe("Google OAuth 2.0 Server-Side Authorization Code Flow", () => {
    before(async () => {
        originals = {
            env: { ...process.env },
            getToken: OAuth2Client.prototype.getToken,
            verifyIdToken: OAuth2Client.prototype.verifyIdToken,
            userFindOne: userModel.findOne,
            userCreate: userModel.create,
        };

        process.env.JWT_SECRET = SECRET;
        process.env.FRONTEND_URL = FRONTEND;
        process.env.BACKEND_URL = BACKEND;
        process.env.GOOGLE_OAUTH_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
        process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-google-client-secret-value";

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    afterEach(() => {
        process.env.JWT_SECRET = SECRET;
        process.env.FRONTEND_URL = FRONTEND;
        process.env.BACKEND_URL = BACKEND;
        process.env.GOOGLE_OAUTH_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
        process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-google-client-secret-value";

        OAuth2Client.prototype.getToken = originals.getToken;
        OAuth2Client.prototype.verifyIdToken = originals.verifyIdToken;
        userModel.findOne = originals.userFindOne;
        userModel.create = originals.userCreate;
    });

    after(async () => {
        for (const key of Object.keys(process.env)) {
            if (!(key in originals.env)) delete process.env[key];
        }
        Object.assign(process.env, originals.env);
        await new Promise((resolve) => server.close(resolve));
    });

    it("generates and timing-safe verifies OAuth state tokens", () => {
        const s1 = generateOAuthState();
        const s2 = generateOAuthState();
        assert.equal(s1.length, 64);
        assert.notEqual(s1, s2);
        assert.equal(verifyOAuthState(s1, s1), true);
        assert.equal(verifyOAuthState(s1, s2), false);
        assert.equal(verifyOAuthState(s1, "short"), false);
        assert.equal(verifyOAuthState("", s1), false);
        assert.equal(verifyOAuthState(null, s1), false);
    });

    it("sanitizes and deduplicates Google-derived usernames", async () => {
        assert.equal(sanitizeUsernameBase("Om Salunkhe!", "om@example.com"), "om_salunkhe");
        assert.match(sanitizeUsernameBase("A", "a@example.com"), /^[a-z0-9_]{3,30}$/);

        const taken = new Set(["om_salunkhe"]);
        const unique = await generateUniqueUsername({
            name: "Om Salunkhe",
            email: "om@example.com",
            findUserByUsername: async (candidate) => (taken.has(candidate) ? { _id: "1" } : null),
        });
        assert.notEqual(unique, "om_salunkhe");
        assert.match(unique, /^om_salunkhe_[a-f0-9]{4}$/);
    });

    it("user model allows passwordless Google users while requiring passwords for local users", async () => {
        const googleUser = new userModel({
            username: "google_user",
            email: "guser@example.com",
            googleId: "google-sub-123",
            authProvider: "google",
            verified: true,
        });
        await googleUser.validate();
        assert.equal(await googleUser.comparePassword("anything"), false);

        const localUser = new userModel({
            username: "local_user",
            email: "luser@example.com",
            authProvider: "local",
        });
        await assert.rejects(() => localUser.validate(), /password/i);
    });

    it("GET /api/auth/google redirects to login error when OAuth is unconfigured", async () => {
        delete process.env.GOOGLE_OAUTH_CLIENT_ID;
        delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;

        const res = await getRaw("/api/auth/google");
        assert.equal(res.status, 302);
        assert.equal(res.location, `${FRONTEND}/login?error=google_not_configured`);
    });

    it("GET /api/auth/google sets httpOnly state cookie and redirects to Google", async () => {
        const res = await getRaw("/api/auth/google");
        assert.equal(res.status, 302);

        const url = new URL(res.location);
        assert.equal(url.hostname, "accounts.google.com");
        assert.equal(url.searchParams.get("client_id"), process.env.GOOGLE_OAUTH_CLIENT_ID);
        assert.equal(url.searchParams.get("redirect_uri"), `${BACKEND}/api/auth/google/callback`);
        assert.match(url.searchParams.get("scope") || "", /openid/);
        assert.match(url.searchParams.get("scope") || "", /email/);
        assert.match(url.searchParams.get("scope") || "", /profile/);

        const stateCookie = extractCookieValue(res.setCookie, "oauth_state");
        assert.ok(stateCookie);
        assert.equal(url.searchParams.get("state"), stateCookie);
        assert.match(res.setCookie, /HttpOnly/i);
        assert.match(res.setCookie, /Path=\/api\/auth\/google/i);
    });

    it("callback redirects cleanly on cancellation or invalid OAuth state without exchanging code", async () => {
        let tokenExchangeCalled = false;
        OAuth2Client.prototype.getToken = async () => {
            tokenExchangeCalled = true;
            return { tokens: {} };
        };

        const cancelled = await getRaw("/api/auth/google/callback?error=access_denied");
        assert.equal(cancelled.status, 302);
        assert.equal(cancelled.location, `${FRONTEND}/login?error=google_cancelled`);

        const badState = await getRaw("/api/auth/google/callback?code=abc&state=wrong", {
            cookie: "oauth_state=expected",
        });
        assert.equal(badState.status, 302);
        assert.equal(badState.location, `${FRONTEND}/login?error=google_state_invalid`);
        assert.equal(tokenExchangeCalled, false);
    });

    it("callback rejects unverified Google email without issuing session cookie", async () => {
        OAuth2Client.prototype.getToken = async () => ({ tokens: { id_token: "fake-id-token" } });
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: "sub-unverified",
                email: "unverified@example.com",
                email_verified: false,
                name: "Unverified User",
            }),
        });

        const state = generateOAuthState();
        const res = await getRaw(`/api/auth/google/callback?code=ok&state=${state}`, {
            cookie: `oauth_state=${state}`,
        });

        assert.equal(res.status, 302);
        assert.equal(res.location, `${FRONTEND}/login?error=email_not_verified`);
        assert.equal(extractCookieValue(res.setCookie, "token"), null);
    });

    it("callback creates verified passwordless Google user and sets JWT httpOnly cookie", async () => {
        OAuth2Client.prototype.getToken = async () => ({ tokens: { id_token: "valid-id-token" } });
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: "google-sub-new-1",
                email: "newuser@example.com",
                email_verified: true,
                name: "New User",
                picture: "https://lh3.googleusercontent.com/avatar.png",
            }),
        });

        let createdDoc = null;
        userModel.findOne = async () => null;
        userModel.create = async (doc) => {
            createdDoc = doc;
            return { _id: "507f1f77bcf86cd799439055", ...doc };
        };

        const state = generateOAuthState();
        const res = await getRaw(`/api/auth/google/callback?code=ok&state=${state}`, {
            cookie: `oauth_state=${state}`,
        });

        assert.equal(res.status, 302);
        assert.equal(res.location, `${FRONTEND}/`);
        assert.equal(createdDoc.authProvider, "google");
        assert.equal(createdDoc.verified, true);
        assert.equal(createdDoc.googleId, "google-sub-new-1");
        assert.equal(createdDoc.password, undefined);

        const tokenCookie = res.setCookies.find((c) => c.startsWith("token="));
        assert.ok(tokenCookie);
        assert.match(tokenCookie, /HttpOnly/i);
        const jwtToken = extractCookieValue(tokenCookie, "token");
        const decoded = jwt.verify(jwtToken, SECRET);
        assert.equal(decoded.id, "507f1f77bcf86cd799439055");
        assert.equal(decoded.type, "auth");
    });

    it("callback safely links verified local account (keeping password) and clears unverified pre-registered password", async () => {
        OAuth2Client.prototype.getToken = async () => ({ tokens: { id_token: "valid-id-token" } });
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: "google-sub-link",
                email: "existing@example.com",
                email_verified: true,
                name: "Existing",
            }),
        });

        // Case 1: existing VERIFIED local user -> preserves password & local provider
        const verifiedUser = {
            _id: "507f1f77bcf86cd799439066",
            username: "existing_local",
            email: "existing@example.com",
            password: "hashed-password",
            authProvider: "local",
            verified: true,
            avatar: "",
            async save() {},
        };
        userModel.findOne = async (query) => (query.googleId ? null : verifiedUser);

        const s1 = generateOAuthState();
        const r1 = await getRaw(`/api/auth/google/callback?code=ok&state=${s1}`, {
            cookie: `oauth_state=${s1}`,
        });
        assert.equal(r1.status, 302);
        assert.equal(r1.location, `${FRONTEND}/`);
        assert.equal(verifiedUser.googleId, "google-sub-link");
        assert.equal(verifiedUser.password, "hashed-password");
        assert.equal(verifiedUser.authProvider, "local");

        // Case 2: existing UNVERIFIED user -> clears password and marks Google-verified
        const unverifiedUser = {
            _id: "507f1f77bcf86cd799439077",
            username: "pre_registered",
            email: "existing@example.com",
            password: "attacker-password",
            authProvider: "local",
            verified: false,
            avatar: "",
            async save() {},
        };
        userModel.findOne = async (query) => (query.googleId ? null : unverifiedUser);

        const s2 = generateOAuthState();
        const r2 = await getRaw(`/api/auth/google/callback?code=ok&state=${s2}`, {
            cookie: `oauth_state=${s2}`,
        });
        assert.equal(r2.status, 302);
        assert.equal(r2.location, `${FRONTEND}/`);
        assert.equal(unverifiedUser.googleId, "google-sub-link");
        assert.equal(unverifiedUser.verified, true);
        assert.equal(unverifiedUser.password, undefined);
        assert.equal(unverifiedUser.authProvider, "google");
    });

    it("callback handles token exchange failure safely without issuing cookie or leaking secret", async () => {
        OAuth2Client.prototype.getToken = async () => {
            throw new Error("invalid_grant");
        };

        const state = generateOAuthState();
        const res = await getRaw(`/api/auth/google/callback?code=bad&state=${state}`, {
            cookie: `oauth_state=${state}`,
        });

        assert.equal(res.status, 302);
        assert.equal(res.location, `${FRONTEND}/login?error=google_failed`);
        assert.equal(extractCookieValue(res.setCookie, "token"), null);
    });

    it("callback rejects linking when email is already bound to a different googleId", async () => {
        OAuth2Client.prototype.getToken = async () => ({ tokens: { id_token: "valid-id-token" } });
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: "google-sub-attacker",
                email: "victim@example.com",
                email_verified: true,
                name: "Attacker",
            }),
        });

        let saveCalled = false;
        const existingUser = {
            _id: "507f1f77bcf86cd799439088",
            username: "victim",
            email: "victim@example.com",
            googleId: "google-sub-original",
            password: "preserved-hashed-password",
            authProvider: "local",
            verified: true,
            async save() {
                saveCalled = true;
            },
        };
        userModel.findOne = async (query) => (query.googleId ? null : existingUser);

        const state = generateOAuthState();
        const res = await getRaw(`/api/auth/google/callback?code=ok&state=${state}`, {
            cookie: `oauth_state=${state}`,
        });

        assert.equal(res.status, 302);
        assert.equal(res.location, `${FRONTEND}/login?error=google_account_conflict`);
        assert.equal(saveCalled, false);
        assert.equal(existingUser.googleId, "google-sub-original");
        assert.equal(existingUser.password, "preserved-hashed-password");
        assert.equal(extractCookieValue(res.setCookie, "token"), null);
    });

    it("callback retries username E11000 duplicate-key conflicts up to a bounded limit", async () => {
        OAuth2Client.prototype.getToken = async () => ({ tokens: { id_token: "valid-id-token" } });
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: "google-sub-race-user",
                email: "race@example.com",
                email_verified: true,
                name: "Race User",
            }),
        });

        let createAttempts = 0;
        userModel.findOne = async () => null;
        userModel.create = async (doc) => {
            createAttempts += 1;
            if (createAttempts === 1) {
                const dupErr = new Error("E11000 duplicate key error index: username_1");
                dupErr.code = 11000;
                dupErr.keyPattern = { username: 1 };
                throw dupErr;
            }
            return { _id: "507f1f77bcf86cd799439091", ...doc };
        };

        const state = generateOAuthState();
        const res = await getRaw(`/api/auth/google/callback?code=ok&state=${state}`, {
            cookie: `oauth_state=${state}`,
        });

        assert.equal(res.status, 302);
        assert.equal(res.location, `${FRONTEND}/`);
        assert.equal(createAttempts, 2);
        assert.ok(res.setCookies.find((c) => c.startsWith("token=")));

        // Verify bounded retry stops at 3 attempts on persistent username conflicts
        createAttempts = 0;
        userModel.create = async () => {
            createAttempts += 1;
            const dupErr = new Error("E11000 duplicate key error index: username_1");
            dupErr.code = 11000;
            dupErr.keyPattern = { username: 1 };
            throw dupErr;
        };

        const state2 = generateOAuthState();
        const res2 = await getRaw(`/api/auth/google/callback?code=ok&state=${state2}`, {
            cookie: `oauth_state=${state2}`,
        });

        assert.equal(res2.status, 302);
        assert.equal(res2.location, `${FRONTEND}/login?error=google_failed`);
        assert.equal(createAttempts, 3);
        assert.equal(extractCookieValue(res2.setCookie, "token"), null);
    });

    it("callback handles googleId E11000 duplicate-key race safely without overwriting accounts", async () => {
        OAuth2Client.prototype.getToken = async () => ({ tokens: { id_token: "valid-id-token" } });
        OAuth2Client.prototype.verifyIdToken = async () => ({
            getPayload: () => ({
                sub: "google-sub-dup",
                email: "dup@example.com",
                email_verified: true,
                name: "Dup User",
            }),
        });

        const racedUser = {
            _id: "507f1f77bcf86cd799439092",
            username: "dup_user",
            email: "dup@example.com",
            googleId: "google-sub-dup",
            authProvider: "google",
            verified: true,
        };

        let findByGoogleCalls = 0;
        userModel.findOne = async (query) => {
            if (query.googleId === "google-sub-dup") {
                findByGoogleCalls += 1;
                return findByGoogleCalls === 1 ? null : racedUser;
            }
            return null;
        };
        userModel.create = async () => {
            const dupErr = new Error("E11000 duplicate key error index: googleId_1");
            dupErr.code = 11000;
            dupErr.keyPattern = { googleId: 1 };
            throw dupErr;
        };

        const state = generateOAuthState();
        const res = await getRaw(`/api/auth/google/callback?code=ok&state=${state}`, {
            cookie: `oauth_state=${state}`,
        });

        assert.equal(res.status, 302);
        assert.equal(res.location, `${FRONTEND}/`);
        const tokenCookie = res.setCookies.find((c) => c.startsWith("token="));
        assert.ok(tokenCookie);
        const decoded = jwt.verify(extractCookieValue(tokenCookie, "token"), SECRET);
        assert.equal(decoded.id, "507f1f77bcf86cd799439092");

        // Mismatched email on duplicate googleId must be rejected safely
        findByGoogleCalls = 0;
        const mismatchedUser = { ...racedUser, email: "other@example.com" };
        userModel.findOne = async (query) => {
            if (query.googleId === "google-sub-dup") {
                findByGoogleCalls += 1;
                return findByGoogleCalls === 1 ? null : mismatchedUser;
            }
            return null;
        };

        const state2 = generateOAuthState();
        const res2 = await getRaw(`/api/auth/google/callback?code=ok&state=${state2}`, {
            cookie: `oauth_state=${state2}`,
        });

        assert.equal(res2.status, 302);
        assert.equal(res2.location, `${FRONTEND}/login?error=google_account_conflict`);
        assert.equal(extractCookieValue(res2.setCookie, "token"), null);
    });
});
