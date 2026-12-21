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
            return res.status(401).json({
                message: "Unauthorized",
                success: false,
                err: "Invalid token",
            });
        }

        req.user = decoded;
        next();
    } catch {
        return res.status(401).json({
            message: "Unauthorized",
            success: false,
            err: "Invalid or expired token",
        });
    }
}
