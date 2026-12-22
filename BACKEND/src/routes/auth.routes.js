import { Router } from "express";
import {
    register,
    verifyEmail,
    login,
    logout,
    getMe,
    resendVerificationEmail,
    googleAuthStart,
    googleAuthCallback,
} from "../controllers/auth.controller.js";
import {
    loginValidator,
    registerValidator,
    resendVerificationValidator,
} from "../validators/auth.validator.js";
import { authUser } from "../middleware/auth.middleware.js";
import { authLimiter, resendLimiter } from "../middleware/rateLimit.middleware.js";

const authRouter = Router();

authRouter.post("/register", authLimiter, registerValidator, register);
authRouter.get("/verify-email", verifyEmail);
authRouter.post("/resend-verification", resendLimiter, resendVerificationValidator, resendVerificationEmail);
authRouter.post("/login", authLimiter, loginValidator, login);
authRouter.post("/logout", logout);
authRouter.get("/get-me", authUser, getMe);
authRouter.get("/google", authLimiter, googleAuthStart);
authRouter.get("/google/callback", authLimiter, googleAuthCallback);

export default authRouter;
