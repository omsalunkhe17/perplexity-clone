import { Router } from "express";
import {
    sendMessage,
    streamMessage,
    getChats,
    getMessages,
    renameChat,
    deleteChat,
} from "../controllers/chat.controller.js";
import { authUser } from "../middleware/auth.middleware.js";
import { chatLimiter } from "../middleware/rateLimit.middleware.js";
import {
    chatIdParamValidator,
    renameChatValidator,
    sendMessageValidator,
} from "../validators/chat.validator.js";

const chatRouter = Router();

chatRouter.post("/message", authUser, chatLimiter, sendMessageValidator, sendMessage);
chatRouter.post("/message/stream", authUser, chatLimiter, sendMessageValidator, streamMessage);
chatRouter.get("/", authUser, getChats);
chatRouter.get("/:chatId/messages", authUser, chatIdParamValidator, getMessages);
chatRouter.patch("/:chatId", authUser, renameChatValidator, renameChat);
chatRouter.delete("/delete/:chatId", authUser, chatIdParamValidator, deleteChat);

export default chatRouter;
