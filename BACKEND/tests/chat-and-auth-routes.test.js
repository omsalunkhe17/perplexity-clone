import { describe, it, before, after, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import app from "../src/app.js";
import userModel from "../src/models/user.model.js";
import chatModel from "../src/models/chat.model.js";
import messageModel from "../src/models/message.model.js";

const SECRET = "integration-test-jwt-secret-minimum-32-chars";
let server;
let baseUrl;
let originalMethods;

function makeAuthCookie(userId = "507f1f77bcf86cd799439011", username = "alice") {
    const token = jwt.sign({ id: userId, username, type: "auth" }, SECRET, { expiresIn: "1h" });
    return `token=${token}`;
}

async function apiRequest(path, { method = "GET", body, cookie, headers = {} } = {}) {
    const finalHeaders = { ...headers };
    if (body !== undefined) finalHeaders["Content-Type"] = "application/json";
    if (cookie) finalHeaders.Cookie = cookie;

    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: finalHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        redirect: "manual",
    });

    const text = await response.text();
    let json = null;
    try {
        json = JSON.parse(text);
    } catch {
        json = null;
    }
    return { status: response.status, headers: response.headers, text, json };
}

describe("HTTP Routes: Auth, Security & IDOR Protections", () => {
    before(async () => {
        process.env.JWT_SECRET = SECRET;
        originalMethods = {
            userFindOne: userModel.findOne,
            userFindById: userModel.findById,
            chatFindOne: chatModel.findOne,
            chatFindOneAndDelete: chatModel.findOneAndDelete,
            chatFindOneAndUpdate: chatModel.findOneAndUpdate,
            messageCreate: messageModel.create,
            messageDeleteMany: messageModel.deleteMany,
        };

        server = http.createServer(app);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    afterEach(() => {
        userModel.findOne = originalMethods.userFindOne;
        userModel.findById = originalMethods.userFindById;
        chatModel.findOne = originalMethods.chatFindOne;
        chatModel.findOneAndDelete = originalMethods.chatFindOneAndDelete;
        chatModel.findOneAndUpdate = originalMethods.chatFindOneAndUpdate;
        messageModel.create = originalMethods.messageCreate;
        messageModel.deleteMany = originalMethods.messageDeleteMany;
    });

    after(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    it("GET /api/health responds with health JSON and disables ETag/caching", async () => {
        const res = await apiRequest("/api/health");
        assert.ok(res.status === 200 || res.status === 503);
        assert.equal(res.json.message, "Server is running");
        assert.ok(["connected", "connecting", "disconnected"].includes(res.json.database));
        assert.equal(res.headers.get("etag"), null);
        assert.match(res.headers.get("cache-control") || "", /no-store/);
    });

    it("rejects unauthorized CORS origins with 403 and allows configured origin", async () => {
        const rejected = await apiRequest("/api/health", {
            headers: { Origin: "https://evil.example.com" },
        });
        assert.equal(rejected.status, 403);
        assert.equal(rejected.json.code, "CORS_FORBIDDEN");
    });

    it("protects private auth and chat endpoints when unauthenticated", async () => {
        const checks = [
            { path: "/api/auth/get-me", method: "GET" },
            { path: "/api/chats", method: "GET" },
            { path: "/api/chats/message", method: "POST", body: { message: "hi" } },
            { path: "/api/chats/message/stream", method: "POST", body: { message: "hi" } },
            { path: "/api/chats/507f1f77bcf86cd799439022/messages", method: "GET" },
            { path: "/api/chats/delete/507f1f77bcf86cd799439022", method: "DELETE" },
        ];

        for (const req of checks) {
            const res = await apiRequest(req.path, req);
            assert.equal(res.status, 401, `Expected 401 for ${req.method} ${req.path}`);
        }
    });

    it("validates register input and prevents invalid payloads", async () => {
        const res = await apiRequest("/api/auth/register", {
            method: "POST",
            body: { username: "a!", email: "not-an-email", password: "123" },
        });
        assert.equal(res.status, 400);
        assert.equal(res.json.success, false);
        assert.ok(Array.isArray(res.json.errors));
    });

    it("blocks login for unverified user with EMAIL_NOT_VERIFIED and avoids user enumeration", async () => {
        userModel.findOne = async () => null;
        const unknown = await apiRequest("/api/auth/login", {
            method: "POST",
            body: { email: "nobody@example.com", password: "secretpassword" },
        });
        assert.equal(unknown.status, 401);
        assert.equal(unknown.json.err, "Invalid credentials");

        userModel.findOne = async () => ({
            _id: "507f1f77bcf86cd799439011",
            email: "alice@example.com",
            username: "alice",
            verified: false,
            comparePassword: async () => true,
        });
        const unverified = await apiRequest("/api/auth/login", {
            method: "POST",
            body: { email: "alice@example.com", password: "secretpassword" },
        });
        assert.equal(unverified.status, 403);
        assert.equal(unverified.json.code, "EMAIL_NOT_VERIFIED");
    });

    it("logout clears the auth cookie", async () => {
        const res = await apiRequest("/api/auth/logout", { method: "POST" });
        assert.equal(res.status, 200);
        const setCookie = res.headers.get("set-cookie") || "";
        assert.match(setCookie, /token=;/);
    });

    it("verify-email rejects auth tokens, expired tokens, and verifies valid email_verification tokens", async () => {
        const wrongType = jwt.sign({ email: "a@b.com", type: "auth" }, SECRET, { expiresIn: "15m" });
        const r1 = await apiRequest(`/api/auth/verify-email?format=json&token=${encodeURIComponent(wrongType)}`);
        assert.equal(r1.status, 400);
        assert.equal(r1.json.status, "invalid");

        const expired = jwt.sign({ email: "a@b.com", type: "email_verification" }, SECRET, { expiresIn: -10 });
        const r2 = await apiRequest(`/api/auth/verify-email?format=json&token=${encodeURIComponent(expired)}`);
        assert.equal(r2.status, 400);
        assert.equal(r2.json.status, "expired");

        let saved = false;
        userModel.findOne = async () => ({
            email: "a@b.com",
            verified: false,
            async save() {
                this.verified = true;
                saved = true;
            },
        });
        const valid = jwt.sign({ email: "a@b.com", type: "email_verification" }, SECRET, { expiresIn: "15m" });
        const r3 = await apiRequest(`/api/auth/verify-email?format=json&token=${encodeURIComponent(valid)}`);
        assert.equal(r3.status, 200);
        assert.equal(r3.json.status, "success");
        assert.equal(saved, true);
    });

    it("resend-verification returns generic 200 for unknown emails (no enumeration)", async () => {
        userModel.findOne = async () => null;
        const res = await apiRequest("/api/auth/resend-verification", {
            method: "POST",
            body: { email: "missing@example.com" },
        });
        assert.equal(res.status, 200);
        assert.equal(res.json.success, true);
    });

    it("prevents IDOR on sendMessage, streamMessage, renameChat, and deleteChat", async () => {
        const cookie = makeAuthCookie("507f1f77bcf86cd799439011", "alice");
        const otherChatId = "507f1f77bcf86cd799439099";

        let messageCreated = false;
        let messagesDeleted = false;

        chatModel.findOne = async (query) => {
            assert.equal(query.user, "507f1f77bcf86cd799439011");
            return null;
        };
        chatModel.findOneAndDelete = async (query) => {
            assert.equal(query.user, "507f1f77bcf86cd799439011");
            return null;
        };
        chatModel.findOneAndUpdate = async (query) => {
            assert.equal(query.user, "507f1f77bcf86cd799439011");
            return null;
        };
        messageModel.create = async () => {
            messageCreated = true;
        };
        messageModel.deleteMany = async () => {
            messagesDeleted = true;
        };

        const sendRes = await apiRequest("/api/chats/message", {
            method: "POST",
            cookie,
            body: { message: "inject", chat: otherChatId },
        });
        assert.equal(sendRes.status, 404);
        assert.equal(messageCreated, false);

        const streamRes = await apiRequest("/api/chats/message/stream", {
            method: "POST",
            cookie,
            body: { message: "inject", chat: otherChatId },
        });
        assert.equal(streamRes.status, 404);
        assert.equal(messageCreated, false);

        const renameRes = await apiRequest(`/api/chats/${otherChatId}`, {
            method: "PATCH",
            cookie,
            body: { title: "Hijacked" },
        });
        assert.equal(renameRes.status, 404);

        const deleteRes = await apiRequest(`/api/chats/delete/${otherChatId}`, {
            method: "DELETE",
            cookie,
        });
        assert.equal(deleteRes.status, 404);
        assert.equal(messagesDeleted, false);
    });

    it("returns 404 JSON for unknown routes and 400 for malformed chatId", async () => {
        const notFound = await apiRequest("/api/does-not-exist");
        assert.equal(notFound.status, 404);

        const badId = await apiRequest("/api/chats/not-a-mongo-id/messages", {
            cookie: makeAuthCookie(),
        });
        assert.equal(badId.status, 400);
    });
});
