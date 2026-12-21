import { useCallback, useRef } from "react";
import { useDispatch } from "react-redux";
import {
  streamMessage,
  getChats,
  getMessages,
  renameChat,
  deleteChat,
} from "../service/chat.api";
import {
  setChats,
  setCurrentChatId,
  setError,
  setLoading,
  setStreaming,
  setStatusText,
  upsertChatMeta,
  addNewMessage,
  appendMessageToken,
  updateMessageSources,
  finalizeMessage,
  removeMessageById,
  stopMessageStreaming,
  setChatMessages,
  renameChatInState,
  removeChatFromState,
} from "../chat.slice";

export const useChat = () => {
  const dispatch = useDispatch();
  const abortRef = useRef(null);

  const stopStreaming = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    dispatch(setStreaming(false));
    dispatch(setStatusText(""));
  }, [dispatch]);

  const handleSendMessage = useCallback(
    async ({ message, chatId }) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }

      const controller = new AbortController();
      abortRef.current = controller;

      let effectiveChatId = chatId || null;
      const tempAiId = `stream-ai-${Date.now()}`;
      let streamError = null;
      let startedStreamingUi = false;

      dispatch(setError(null));
      dispatch(setStreaming(true));
      dispatch(setStatusText("Thinking..."));

      try {
        await streamMessage({
          message,
          chatId: effectiveChatId,
          signal: controller.signal,
          onMeta: ({ chat, userMessage }) => {
            effectiveChatId = chat._id;
            dispatch(
              upsertChatMeta({
                chatId: chat._id,
                title: chat.title,
                lastUpdated: chat.updatedAt,
              }),
            );
            dispatch(setCurrentChatId(chat._id));
            dispatch(
              addNewMessage({
                chatId: chat._id,
                id: userMessage?._id,
                content: userMessage?.content ?? message,
                role: "user",
              }),
            );
            dispatch(
              addNewMessage({
                chatId: chat._id,
                id: tempAiId,
                content: "",
                role: "ai",
                sources: [],
                isStreaming: true,
              }),
            );
            startedStreamingUi = true;
          },
          onStatus: (status) => {
            if (status?.message) {
              dispatch(setStatusText(status.message));
            }
          },
          onSources: ({ sources }) => {
            if (effectiveChatId && Array.isArray(sources)) {
              dispatch(
                updateMessageSources({
                  chatId: effectiveChatId,
                  messageId: tempAiId,
                  sources,
                }),
              );
            }
          },
          onToken: ({ text }) => {
            if (effectiveChatId && text) {
              dispatch(setStatusText(""));
              dispatch(
                appendMessageToken({
                  chatId: effectiveChatId,
                  messageId: tempAiId,
                  token: text,
                }),
              );
            }
          },
          onDone: ({ chat, aiMessage }) => {
            if (effectiveChatId) {
              dispatch(
                upsertChatMeta({
                  chatId: effectiveChatId,
                  title: chat?.title,
                  lastUpdated: chat?.updatedAt,
                }),
              );
              dispatch(
                finalizeMessage({
                  chatId: effectiveChatId,
                  tempMessageId: tempAiId,
                  finalMessage: aiMessage,
                }),
              );
            }
          },
          onError: (errPayload) => {
            streamError = errPayload?.message || "Failed to generate response.";
            dispatch(setError(streamError));
          },
        });

        if (streamError && effectiveChatId) {
          dispatch(
            removeMessageById({
              chatId: effectiveChatId,
              messageId: tempAiId,
            }),
          );
          return { success: false, error: streamError };
        }

        return { success: !streamError };
      } catch (error) {
        if (error.name === "AbortError") {
          if (effectiveChatId && startedStreamingUi) {
            dispatch(
              stopMessageStreaming({
                chatId: effectiveChatId,
                messageId: tempAiId,
              }),
            );
          }
          return { success: false, aborted: true };
        }

        const errorMsg =
          error.response?.data?.message ||
          error.message ||
          "Failed to send message";
        dispatch(setError(errorMsg));

        if (effectiveChatId && startedStreamingUi) {
          dispatch(
            removeMessageById({
              chatId: effectiveChatId,
              messageId: tempAiId,
            }),
          );
        }

        return { success: false, error: errorMsg };
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        dispatch(setStreaming(false));
        dispatch(setStatusText(""));
      }
    },
    [dispatch],
  );

  const handleGetChats = useCallback(async () => {
    try {
      dispatch(setLoading(true));
      dispatch(setError(null));
      const data = await getChats();
      const { chats = [] } = data;
      dispatch(
        setChats(
          chats.reduce((acc, chat) => {
            acc[chat._id] = {
              id: chat._id,
              title: chat.title,
              messages: [],
              loaded: false,
              lastUpdated: chat.updatedAt || chat.createdAt,
            };
            return acc;
          }, {}),
        ),
      );
    } catch (error) {
      dispatch(
        setError(
          error.response?.data?.message || "Failed to load chat history.",
        ),
      );
    } finally {
      dispatch(setLoading(false));
    }
  }, [dispatch]);

  const handleOpenChat = useCallback(
    async (chatId, chatsMap) => {
      try {
        dispatch(setError(null));
        dispatch(setCurrentChatId(chatId));

        if (!chatsMap[chatId]?.loaded) {
          dispatch(setLoading(true));
          const data = await getMessages(chatId);
          const formattedMessages = (data.messages || []).map((msg) => ({
            id: msg._id,
            content: msg.content,
            role: msg.role,
            sources: msg.sources || [],
            isStreaming: false,
          }));

          dispatch(
            setChatMessages({
              chatId,
              messages: formattedMessages,
            }),
          );
        }
      } catch (error) {
        dispatch(
          setError(
            error.response?.data?.message || "Failed to load conversation.",
          ),
        );
      } finally {
        dispatch(setLoading(false));
      }
    },
    [dispatch],
  );

  const handleRenameChat = useCallback(
    async ({ chatId, title }) => {
      const trimmed = title.trim();
      if (!trimmed) return { success: false };
      try {
        dispatch(setError(null));
        const data = await renameChat({ chatId, title: trimmed });
        dispatch(
          renameChatInState({
            chatId,
            title: data.chat?.title || trimmed,
            lastUpdated: data.chat?.updatedAt,
          }),
        );
        return { success: true };
      } catch (error) {
        const msg =
          error.response?.data?.message || "Failed to rename chat.";
        dispatch(setError(msg));
        return { success: false, error: msg };
      }
    },
    [dispatch],
  );

  const handleDeleteChat = useCallback(
    async (chatId) => {
      try {
        dispatch(setError(null));
        await deleteChat(chatId);
        dispatch(removeChatFromState(chatId));
        return { success: true };
      } catch (error) {
        const msg =
          error.response?.data?.message || "Failed to delete chat.";
        dispatch(setError(msg));
        return { success: false, error: msg };
      }
    },
    [dispatch],
  );

  const handleNewChat = useCallback(() => {
    stopStreaming();
    dispatch(setError(null));
    dispatch(setCurrentChatId(null));
  }, [dispatch, stopStreaming]);

  const clearError = useCallback(() => {
    dispatch(setError(null));
  }, [dispatch]);

  return {
    handleSendMessage,
    handleGetChats,
    handleOpenChat,
    handleRenameChat,
    handleDeleteChat,
    handleNewChat,
    stopStreaming,
    clearError,
  };
};
