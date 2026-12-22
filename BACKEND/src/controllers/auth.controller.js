import userModel from "../models/user.model.js";
import jwt from "jsonwebtoken";
import { sendEmail } from "../services/mail.service.js";
import {
    buildGoogleAuthUrl,
    exchangeCodeAndVerifyIdToken,
    generateOAuthState,
    generateUniqueUsername,
    isGoogleOAuthConfigured,
    verifyOAuthState,
} from "../services/googleAuth.service.js";
import {
    getBackendUrl,
    getClearCookieOptions,
    getClearOAuthStateCookieOptions,
    getCookieOptions,
    getOAuthStateCookieOptions,
    getPrimaryFrontendUrl,
} from "../config/env.js";
import { escapeHtml } from "../utils/errors.js";

function issueAuthCookie(res, user) {
    const token = jwt.sign(
        {
            id: user._id,
            username: user.username,
            type: "auth",
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );

    res.cookie("token", token, getCookieOptions());
    return token;
}

function getDuplicateKeyField(err) {
    if (err?.code !== 11000) return null;
    if (err.keyPattern && typeof err.keyPattern === "object") {
        const key = Object.keys(err.keyPattern)[0];
        if (key) return key;
    }
    if (err.keyValue && typeof err.keyValue === "object") {
        const key = Object.keys(err.keyValue)[0];
        if (key) return key;
    }
    const msg = String(err.message || "");
    if (/username/i.test(msg)) return "username";
    if (/googleId/i.test(msg)) return "googleId";
    if (/email/i.test(msg)) return "email";
    return "unknown";
}

function serializeUser(user) {
    return {
        id: user._id,
        username: user.username,
        email: user.email,
        verified: user.verified,
        authProvider: user.authProvider || "local",
        avatar: user.avatar || "",
    };
}

function signEmailVerificationToken(email) {
    return jwt.sign(
        { email, type: "email_verification" },
        process.env.JWT_SECRET,
        { expiresIn: "15m" }
    );
}

function buildVerificationEmailHtml({ username, verificationUrl, isResend = false }) {
    const safeUsername = escapeHtml(username);
    const intro = isResend
        ? "Here is your new email verification link (valid for 15 minutes):"
        : "Thank you for registering at <strong>Perplexity Clone</strong>. Please verify your email address by clicking the link below (valid for 15 minutes):";

    return `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #18181b;">
            <p>Hi ${safeUsername},</p>
            <p>${intro}</p>
            <p><a href="${verificationUrl}" style="display:inline-block;padding:10px 18px;background:#0891b2;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">Verify Email</a></p>
            <p style="font-size:12px;color:#52525b;">If the button doesn't work, copy and paste this link into your browser:<br>${escapeHtml(verificationUrl)}</p>
            <p>If you did not create an account, you can safely ignore this email.</p>
        </div>
    `;
}

export async function register(req, res) {
    const { username, email, password } = req.body;

    const existingUser = await userModel.findOne({
        $or: [{ email }, { username }],
    });

    if (existingUser) {
        console.warn("[auth] register rejected: email or username already exists");
        return res.status(400).json({
            message: "User with this email or username already exists",
            success: false,
            err: "User already exists",
        });
    }

    const user = await userModel.create({ username, email, password });

    const emailVerificationToken = signEmailVerificationToken(user.email);
    const backendUrl = getBackendUrl();
    const verificationUrl = `${backendUrl}/api/auth/verify-email?token=${encodeURIComponent(emailVerificationToken)}`;

    try {
        await sendEmail({
            to: user.email,
            subject: "Verify your email address",
            html: buildVerificationEmailHtml({
                username: user.username,
                verificationUrl,
            }),
            text: `Hi ${user.username}, verify your email using this link (expires in 15 minutes): ${verificationUrl}`,
        });
        console.log(`[auth] user registered and verification email queued (origin: ${backendUrl})`);
    } catch (err) {
        // Avoid leaving an unreachable unverified account if email dispatch fails.
        console.error(`[auth] register email failed (${err.code || err.name}); rolling back user record`);
        try {
            await userModel.findByIdAndDelete(user._id);
        } catch (rollbackErr) {
            console.error("[auth] failed to rollback unverified user:", rollbackErr.message);
        }
        throw err;
    }

    res.status(201).json({
        message: "Registration successful! Please check your email to verify your account.",
        success: true,
        user: {
            id: user._id,
            username: user.username,
            email: user.email,
            verified: user.verified,
        },
    });
}

/**
 * @desc Login user and set httpOnly JWT cookie
 * @route POST /api/auth/login
 * @access Public
 */
export async function login(req, res) {
    const { email, password } = req.body;

    const user = await userModel.findOne({ email });

    if (!user) {
        console.warn("[auth] login failed: user not found");
        return res.status(401).json({
            message: "Invalid email or password",
            success: false,
            err: "Invalid credentials",
        });
    }

    const isPasswordMatch = await user.comparePassword(password);

    if (!isPasswordMatch) {
        console.warn("[auth] login failed: password mismatch");
        return res.status(401).json({
            message: "Invalid email or password",
            success: false,
            err: "Invalid credentials",
        });
    }

    if (!user.verified) {
        console.warn("[auth] login blocked: email not verified");
        return res.status(403).json({
            message: "Please verify your email before logging in",
            success: false,
            code: "EMAIL_NOT_VERIFIED",
            err: "Email not verified",
        });
    }

    issueAuthCookie(res, user);

    res.status(200).json({
        message: "Login successful",
        success: true,
        user: serializeUser(user),
    });
}

/**
 * @desc Logout user and clear auth cookie
 * @route POST /api/auth/logout
 * @access Public
 */
export async function logout(req, res) {
    res.clearCookie("token", getClearCookieOptions());
    res.status(200).json({
        message: "Logged out successfully",
        success: true,
    });
}

/**
 * @desc Get current logged in user's details
 * @route GET /api/auth/get-me
 * @access Private
 */
export async function getMe(req, res) {
    const userId = req.user.id;

    const user = await userModel.findById(userId).select("-password");

    if (!user) {
        return res.status(404).json({
            message: "User not found",
            success: false,
            err: "User not found",
        });
    }

    res.status(200).json({
        message: "User details fetched successfully",
        success: true,
        user: {
            ...serializeUser(user),
            createdAt: user.createdAt,
        },
    });
}

/**
 * @desc Verify user's email address
 * @route GET /api/auth/verify-email
 * @access Public
 */
export async function verifyEmail(req, res) {
    const { token, format } = req.query;
    const frontendUrl = getPrimaryFrontendUrl();
    const wantsJson = format === "json" || req.accepts(["html", "json"]) === "json";

    const respond = (statusCode, statusKey, message) => {
        if (wantsJson) {
            return res.status(statusCode).json({
                success: statusKey === "success" || statusKey === "already-verified",
                status: statusKey,
                message,
            });
        }
        return res.redirect(302, `${frontendUrl}/verify-email?status=${encodeURIComponent(statusKey)}`);
    };

    if (!token || typeof token !== "string") {
        console.warn("[auth] verify-email failed: missing token");
        return respond(400, "invalid", "Verification token is missing.");
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        if (!decoded?.email || (decoded.type && decoded.type !== "email_verification")) {
            console.warn("[auth] verify-email failed: invalid token payload/type");
            return respond(400, "invalid", "Invalid verification token.");
        }

        const user = await userModel.findOne({ email: decoded.email });

        if (!user) {
            console.warn("[auth] verify-email failed: user not found for token");
            return respond(400, "invalid", "Invalid verification token.");
        }

        if (user.verified) {
            return respond(200, "already-verified", "This email address has already been verified.");
        }

        user.verified = true;
        await user.save();

        console.log("[auth] email verified successfully");
        return respond(200, "success", "Your email has been verified successfully.");
    } catch (err) {
        const statusKey = err.name === "TokenExpiredError" ? "expired" : "invalid";
        console.warn(`[auth] verify-email failed: ${err.name}`);
        const message =
            err.name === "TokenExpiredError"
                ? "Verification link has expired. Please request a new one."
                : "Invalid verification link.";
        return respond(400, statusKey, message);
    }
}

/**
 * @desc Resend verification email
 * @route POST /api/auth/resend-verification
 * @access Public
 */
export async function resendVerificationEmail(req, res) {
    const { email } = req.body;
    const genericMessage =
        "If an unverified account exists for that email, a new verification link has been sent.";

    const user = await userModel.findOne({ email });

    if (!user || user.verified) {
        return res.status(200).json({
            message: genericMessage,
            success: true,
        });
    }

    const emailVerificationToken = signEmailVerificationToken(user.email);
    const verificationUrl = `${getBackendUrl()}/api/auth/verify-email?token=${encodeURIComponent(emailVerificationToken)}`;

    await sendEmail({
        to: user.email,
        subject: "Verify your email address",
        html: buildVerificationEmailHtml({
            username: user.username,
            verificationUrl,
            isResend: true,
        }),
        text: `Hi ${user.username}, here is your new verification link (expires in 15 minutes): ${verificationUrl}`,
    });

    return res.status(200).json({
        message: genericMessage,
        success: true,
    });
}

/**
 * @desc Start Google OAuth 2.0 Authorization Code flow
 * @route GET /api/auth/google
 * @access Public
 */
export async function googleAuthStart(req, res) {
    const frontendUrl = getPrimaryFrontendUrl();

    if (!isGoogleOAuthConfigured()) {
        console.warn("[auth] google OAuth requested but not configured");
        return res.redirect(302, `${frontendUrl}/login?error=google_not_configured`);
    }

    const state = generateOAuthState();
    res.cookie("oauth_state", state, getOAuthStateCookieOptions());

    const authUrl = buildGoogleAuthUrl(state);
    return res.redirect(302, authUrl);
}

/**
 * @desc Handle Google OAuth 2.0 callback, verify ID token, upsert user, issue JWT cookie
 * @route GET /api/auth/google/callback
 * @access Public
 */
export async function googleAuthCallback(req, res) {
    const frontendUrl = getPrimaryFrontendUrl();
    const { code, state, error } = req.query;
    const cookieState = req.cookies?.oauth_state;

    res.clearCookie("oauth_state", getClearOAuthStateCookieOptions());

    if (error) {
        console.warn(`[auth] google OAuth cancelled or denied: ${String(error).slice(0, 60)}`);
        return res.redirect(302, `${frontendUrl}/login?error=google_cancelled`);
    }

    if (!code || typeof code !== "string") {
        console.warn("[auth] google OAuth callback missing authorization code");
        return res.redirect(302, `${frontendUrl}/login?error=google_failed`);
    }

    if (!verifyOAuthState(state, cookieState)) {
        console.warn("[auth] google OAuth state mismatch or missing cookie");
        return res.redirect(302, `${frontendUrl}/login?error=google_state_invalid`);
    }

    try {
        const profile = await exchangeCodeAndVerifyIdToken(code);

        let user = await userModel.findOne({ googleId: profile.googleId });

        if (!user) {
            const existingByEmail = await userModel.findOne({ email: profile.email });

            if (existingByEmail) {
                if (existingByEmail.googleId && existingByEmail.googleId !== profile.googleId) {
                    console.warn("[auth] google OAuth rejected: email already linked to a different Google ID");
                    return res.redirect(302, `${frontendUrl}/login?error=google_account_conflict`);
                }

                if (!existingByEmail.googleId) {
                    existingByEmail.googleId = profile.googleId;
                }
                if (!existingByEmail.avatar && profile.avatar) {
                    existingByEmail.avatar = profile.avatar;
                }
                if (!existingByEmail.verified) {
                    // Prevent takeover via an unverified pre-registered password.
                    existingByEmail.password = undefined;
                    existingByEmail.authProvider = "google";
                    existingByEmail.verified = true;
                }
                await existingByEmail.save();
                user = existingByEmail;
                console.log("[auth] linked existing account to Google OAuth");
            } else {
                const MAX_CREATE_ATTEMPTS = 3;

                for (let attempt = 1; attempt <= MAX_CREATE_ATTEMPTS; attempt += 1) {
                    const username = await generateUniqueUsername({
                        name: profile.name,
                        email: profile.email,
                        findUserByUsername: (candidate) =>
                            userModel.findOne({ username: candidate }, "_id"),
                    });

                    try {
                        user = await userModel.create({
                            username,
                            email: profile.email,
                            googleId: profile.googleId,
                            authProvider: "google",
                            avatar: profile.avatar,
                            verified: true,
                        });
                        console.log("[auth] created new verified Google OAuth user");
                        break;
                    } catch (createErr) {
                        const dupField = getDuplicateKeyField(createErr);

                        if (dupField === "username" && attempt < MAX_CREATE_ATTEMPTS) {
                            console.warn(
                                `[auth] google user creation username conflict (attempt ${attempt}/${MAX_CREATE_ATTEMPTS}), retrying`
                            );
                            continue;
                        }

                        if (dupField === "googleId") {
                            const existingByGoogleId = await userModel.findOne({
                                googleId: profile.googleId,
                            });
                            if (existingByGoogleId && existingByGoogleId.email === profile.email) {
                                user = existingByGoogleId;
                                console.log("[auth] resolved concurrent Google user creation by googleId");
                                break;
                            }
                            console.warn("[auth] google OAuth duplicate googleId could not be safely resolved");
                            return res.redirect(302, `${frontendUrl}/login?error=google_account_conflict`);
                        }

                        if (dupField === "email") {
                            const racedByEmail = await userModel.findOne({ email: profile.email });
                            if (
                                racedByEmail &&
                                racedByEmail.googleId &&
                                racedByEmail.googleId !== profile.googleId
                            ) {
                                console.warn("[auth] google OAuth concurrent email conflict with different Google ID");
                                return res.redirect(302, `${frontendUrl}/login?error=google_account_conflict`);
                            }
                            if (racedByEmail && racedByEmail.googleId === profile.googleId) {
                                user = racedByEmail;
                                console.log("[auth] resolved concurrent Google user creation by email and googleId");
                                break;
                            }
                        }

                        throw createErr;
                    }
                }
            }
        }

        issueAuthCookie(res, user);
        return res.redirect(302, `${frontendUrl}/`);
    } catch (err) {
        if (err?.code === "GOOGLE_EMAIL_NOT_VERIFIED") {
            console.warn("[auth] google OAuth rejected: email_verified is false");
            return res.redirect(302, `${frontendUrl}/login?error=email_not_verified`);
        }

        console.error("[auth] google OAuth callback failed:", {
            code: err?.code || null,
            name: err?.name || "Error",
            reason: String(err?.message || "Unknown error").slice(0, 180),
        });
        return res.redirect(302, `${frontendUrl}/login?error=google_failed`);
    }
}
