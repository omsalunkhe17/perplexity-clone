import jwt from "jsonwebtoken";

export function authUser(req, res, next) {
    const token = req.cookies?.token;

    if (!token) {
        return res.status(401).json({
            message: "Unauthorized",
            success: false,
            err: "No token provided",
        });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        if (!decoded?.id || (decoded.type && decoded.type !== "auth")) {
            console.warn(`[auth] rejected token with invalid type/payload on ${req.method} ${req.originalUrl}`);
            return res.status(401).json({
                message: "Unauthorized",
                success: false,
                err: "Invalid token",
            });
        }

        req.user = decoded;
        next();
    } catch (err) {
        console.warn(`[auth] token verification failed (${err.name}) on ${req.method} ${req.originalUrl}`);
        return res.status(401).json({
            message: "Unauthorized",
            success: false,
            err: "Invalid or expired token",
        });
    }
}
