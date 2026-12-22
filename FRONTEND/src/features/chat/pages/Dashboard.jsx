import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useChat } from "../hook/useChat";
import { useAuth } from "../../auth/hook/useAuth";
import ChatSidebar from "../components/ChatSidebar";
import MessageItem from "../components/MessageItem";
import BrandLogo from "../../../shared/BrandLogo";

const EXAMPLE_PROMPTS = [
  "What is React and why do developers use it?",
  "What are the latest developments in React?",
  "Explain JWT authentication with httpOnly cookies",
  "Compare Groq, OpenAI, and Ollama for AI agents",
];

const Dashboard = () => {
  const {
    handleSendMessage,
    handleGetChats,
    handleOpenChat,
    handleRenameChat,
    handleDeleteChat,
    handleNewChat,
    stopStreaming,
    clearError,
  } = useChat();
  const { handleLogout } = useAuth();

  const [chatInput, setChatInput] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const messagesEndRef = useRef(null);
  const hasLoadedChatsRef = useRef(false);

  const user = useSelector((state) => state.auth.user);
  const chats = useSelector((state) => state.chat.chats);
  const currentChatId = useSelector((state) => state.chat.currentChatId);
  const isLoading = useSelector((state) => state.chat.isLoading);
  const isStreaming = useSelector((state) => state.chat.isStreaming);
  const statusText = useSelector((state) => state.chat.statusText);
  const error = useSelector((state) => state.chat.error);

  const activeChat = currentChatId ? chats[currentChatId] : null;
  const activeMessages = activeChat?.messages || [];
  const lastMessageContent = activeMessages[activeMessages.length - 1]?.content || "";

  useEffect(() => {
    if (hasLoadedChatsRef.current) return;
    hasLoadedChatsRef.current = true;
    handleGetChats();
  }, [handleGetChats]);

  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const handleSelectChat = useCallback(
    (chatId) => handleOpenChat(chatId, chats),
    [handleOpenChat, chats],
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeMessages.length, lastMessageContent]);

  const submitMessage = async (text) => {
    const trimmedMessage = text.trim();
    if (!trimmedMessage || isStreaming) return;

    setChatInput("");
    const result = await handleSendMessage({
      message: trimmedMessage,
      chatId: currentChatId,
    });

    if (!result?.success && !result?.aborted && !currentChatId) {
      setChatInput(trimmedMessage);
    }
  };

  const handleSubmitForm = (event) => {
    event.preventDefault();
    submitMessage(chatInput);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitMessage(chatInput);
    }
  };

  return (
    <main className="h-screen w-full overflow-hidden bg-[#07090f] p-2 text-zinc-100 md:p-4">
      <section className="mx-auto flex h-full w-full gap-4">
        <ChatSidebar
          chats={chats}
          currentChatId={currentChatId}
          user={user}
          isOpen={sidebarOpen}
          onClose={closeSidebar}
          onNewChat={handleNewChat}
          onSelectChat={handleSelectChat}
          onRenameChat={handleRenameChat}
          onDeleteChat={handleDeleteChat}
          onLogout={handleLogout}
        />

        <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-800/80 bg-[#090c14]">
          <header className="flex items-center justify-between border-b border-zinc-800/70 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-zinc-800 md:hidden"
                aria-label="Open chat history"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                </svg>
              </button>
              <div className="md:hidden">
                <BrandLogo size="sm" showText={false} />
              </div>
              <h1 className="truncate text-sm font-medium text-zinc-200 sm:text-base">
                {activeChat?.title || "New search"}
              </h1>
            </div>

            <button
              type="button"
              onClick={handleNewChat}
              className="rounded-lg border border-zinc-700/80 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-[#31b8c6]/60 hover:text-white md:hidden"
            >
              New
            </button>
          </header>

          {error && (
            <div className="mx-auto mt-3 flex w-[calc(100%-2rem)] max-w-3xl items-start justify-between gap-3 rounded-xl border border-red-500/35 bg-red-950/35 px-4 py-2.5 text-sm text-red-200">
              <span>{error}</span>
              <button
                type="button"
                onClick={clearError}
                className="shrink-0 text-xs font-medium text-red-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
              {isLoading && activeMessages.length === 0 ? (
                <div className="space-y-3 py-8">
                  <div className="h-4 w-2/3 animate-pulse rounded bg-zinc-800" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-zinc-800" />
                  <div className="h-24 w-full animate-pulse rounded-2xl bg-zinc-900" />
                </div>
              ) : activeMessages.length === 0 ? (
                <div className="flex min-h-[52vh] flex-col items-center justify-center text-center">
                  <BrandLogo size="lg" />
                  <h2 className="mt-5 text-2xl font-semibold text-white sm:text-3xl">
                    Where should we start?
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-zinc-400">
                    Ask a concept question directly, or ask about current news and
                    releases to trigger live web search with citations.
                  </p>
                  <div className="mt-7 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {EXAMPLE_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => submitMessage(prompt)}
                        className="rounded-xl border border-zinc-800 bg-[#0d121d] px-4 py-3 text-left text-sm text-zinc-300 transition hover:border-[#31b8c6]/50 hover:text-white"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                activeMessages.map((message, index) => (
                  <MessageItem
                    key={message.id || `msg-${index}`}
                    message={message}
                    statusText={
                      index === activeMessages.length - 1 ? statusText : ""
                    }
                  />
                ))
              )}

              {isStreaming && activeMessages.length === 0 && (
                <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-[#31b8c6]/30 bg-[#31b8c6]/10 px-4 py-2 text-xs font-medium text-[#7fe0ea]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#31b8c6]" />
                  <span>{statusText || "Thinking..."}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          </div>

          <footer className="border-t border-zinc-800/70 bg-[#080b12] px-4 py-3 sm:px-6 sm:py-4">
            <form
              onSubmit={handleSubmitForm}
              className="mx-auto flex w-full max-w-3xl items-end gap-2.5 rounded-2xl border border-zinc-700/80 bg-[#0d121d] p-2 transition focus-within:border-[#31b8c6]/70"
            >
              <textarea
                rows={1}
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask anything or follow up..."
                className="max-h-36 flex-1 resize-none bg-transparent px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-500 sm:text-base"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  className="shrink-0 rounded-xl border border-zinc-600 bg-zinc-800 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-700"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  className="shrink-0 rounded-xl bg-[#31b8c6] px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-[#45c7d4] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Send
                </button>
              )}
            </form>
          </footer>
        </div>
      </section>
    </main>
  );
};

export default Dashboard;
