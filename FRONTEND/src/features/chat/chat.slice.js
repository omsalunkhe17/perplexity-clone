import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  chats: {},
  currentChatId: null,
  isLoading: false,
  isStreaming: false,
  statusText: "",
  error: null,
};

const ensureChat = (state, chatId, title = "New Chat") => {
  if (!state.chats[chatId]) {
    state.chats[chatId] = {
      id: chatId,
      title,
      messages: [],
      loaded: true,
      lastUpdated: new Date().toISOString(),
    };
  }
  return state.chats[chatId];
};

const chatSlice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    createNewChat: (state, action) => {
      const { chatId, title, lastUpdated } = action.payload;
      state.chats[chatId] = {
        id: chatId,
        title: title || "New Chat",
        messages: [],
        loaded: true,
        lastUpdated: lastUpdated || new Date().toISOString(),
      };
    },
    upsertChatMeta: (state, action) => {
      const { chatId, title, lastUpdated } = action.payload;
      const existing = ensureChat(state, chatId, title);
      if (title) existing.title = title;
      if (lastUpdated) existing.lastUpdated = lastUpdated;
    },
    addNewMessage: (state, action) => {
      const { chatId, id, content, role, sources = [], isStreaming = false } =
        action.payload;
      const chat = ensureChat(state, chatId);
      if (id && chat.messages.some((m) => m.id === id)) {
        return;
      }
      chat.messages.push({
        id: id || `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        content,
        role,
        sources,
        isStreaming,
      });
      chat.lastUpdated = new Date().toISOString();
    },
    appendMessageToken: (state, action) => {
      const { chatId, messageId, token } = action.payload;
      const chat = state.chats[chatId];
      if (!chat) return;
      const msg = chat.messages.find((m) => m.id === messageId);
      if (msg) {
        msg.content += token;
      }
    },
    updateMessageSources: (state, action) => {
      const { chatId, messageId, sources } = action.payload;
      const chat = state.chats[chatId];
      if (!chat) return;
      const msg = chat.messages.find((m) => m.id === messageId);
      if (msg) {
        msg.sources = sources;
      }
    },
    finalizeMessage: (state, action) => {
      const { chatId, tempMessageId, finalMessage } = action.payload;
      const chat = state.chats[chatId];
      if (!chat) return;
      const idx = chat.messages.findIndex((m) => m.id === tempMessageId);
      const formatted = {
        id: finalMessage?._id || finalMessage?.id || tempMessageId,
        content: finalMessage?.content ?? "",
        role: finalMessage?.role || "ai",
        sources: finalMessage?.sources || [],
        isStreaming: false,
      };
      if (idx !== -1) {
        chat.messages[idx] = formatted;
      } else if (!chat.messages.some((m) => m.id === formatted.id)) {
        chat.messages.push(formatted);
      }
      chat.lastUpdated = new Date().toISOString();
    },
    removeMessageById: (state, action) => {
      const { chatId, messageId } = action.payload;
      const chat = state.chats[chatId];
      if (!chat) return;
      chat.messages = chat.messages.filter((m) => m.id !== messageId);
    },
    stopMessageStreaming: (state, action) => {
      const { chatId, messageId } = action.payload;
      const chat = state.chats[chatId];
      if (!chat) return;
      const msg = chat.messages.find((m) => m.id === messageId);
      if (msg) {
        msg.isStreaming = false;
      }
    },
    setChatMessages: (state, action) => {
      const { chatId, messages } = action.payload;
      const chat = ensureChat(state, chatId);
      chat.messages = messages;
      chat.loaded = true;
    },
    renameChatInState: (state, action) => {
      const { chatId, title, lastUpdated } = action.payload;
      const chat = state.chats[chatId];
      if (chat) {
        chat.title = title;
        if (lastUpdated) chat.lastUpdated = lastUpdated;
      }
    },
    removeChatFromState: (state, action) => {
      const chatId = action.payload;
      delete state.chats[chatId];
      if (state.currentChatId === chatId) {
        state.currentChatId = null;
      }
    },
    setChats: (state, action) => {
      state.chats = action.payload;
    },
    setCurrentChatId: (state, action) => {
      state.currentChatId = action.payload;
    },
    setLoading: (state, action) => {
      state.isLoading = action.payload;
    },
    setStreaming: (state, action) => {
      state.isStreaming = action.payload;
    },
    setStatusText: (state, action) => {
      state.statusText = action.payload;
    },
    setError: (state, action) => {
      state.error = action.payload;
    },
    resetChatState: () => initialState,
  },
});

export const {
  setChats,
  setCurrentChatId,
  setLoading,
  setStreaming,
  setStatusText,
  setError,
  createNewChat,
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
  resetChatState,
} = chatSlice.actions;

export default chatSlice.reducer;
