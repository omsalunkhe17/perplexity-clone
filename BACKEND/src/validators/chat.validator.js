import { body, param } from "express-validator";
import { validate } from "./auth.validator.js";

export const sendMessageValidator = [
    body("message")
        .trim()
        .notEmpty().withMessage("Message is required")
        .isLength({ max: 8000 }).withMessage("Message cannot exceed 8000 characters"),

    body("chat")
        .optional({ values: "null" })
        .isMongoId().withMessage("Invalid chat ID"),

    validate,
];

export const chatIdParamValidator = [
    param("chatId")
        .isMongoId().withMessage("Invalid chat ID"),

    validate,
];

export const renameChatValidator = [
    param("chatId")
        .isMongoId().withMessage("Invalid chat ID"),

    body("title")
        .trim()
        .notEmpty().withMessage("Title is required")
        .isLength({ min: 1, max: 100 }).withMessage("Title must be between 1 and 100 characters"),

    validate,
];
