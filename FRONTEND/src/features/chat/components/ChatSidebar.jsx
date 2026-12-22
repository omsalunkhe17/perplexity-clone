import React, { memo, useState } from "react";
import BrandLogo from "../../../shared/BrandLogo";

const ChatSidebar = ({
  chats,
  currentChatId,
  user,
  isOpen,
  onClose,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
  onLogout,
}) => {
  const [editingId, setEditingId] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");

  const sortedChats = Object.values(chats).sort((a, b) => {
    const timeA = a.lastUpdated ? new Date(a.lastUpdated).getTime() : 0;
    const timeB = b.lastUpdated ? new Date(b.lastUpdated).getTime() : 0;
    return timeB - timeA;
  });

  const startEditing = (event, chat) => {
    event.stopPropagation();
    setEditingId(chat.id);
    setEditingTitle(chat.title);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingTitle("");
  };

  const submitRename = async (event, chatId) => {
    event.preventDefault();
    event.stopPropagation();
    if (!editingTitle.trim()) return;
    const result = await onRenameChat({ chatId, title: editingTitle });
    if (result?.success) {
      cancelEditing();
    }
  };

  const confirmDelete = (event, chat) => {
    event.stopPropagation();
    onDeleteChat(chat.id);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#080b12] p-4">
      <div className="mb-4 flex items-center justify-between">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white md:hidden"
          aria-label="Close sidebar"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          onNewChat();
          onClose();
        }}
        className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#31b8c6]/45 bg-[#31b8c6]/10 px-3.5 py-2.5 text-sm font-medium text-[#7fe0ea] transition hover:bg-[#31b8c6]/20"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
        New chat
      </button>

      <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
        History
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto pr-1">
        {sortedChats.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-800 px-3 py-4 text-center text-xs text-zinc-500">
            Your conversations will appear here.
          </p>
        ) : (
          sortedChats.map((chat) => {
            const isActive = chat.id === currentChatId;
            const isEditing = editingId === chat.id;

            return (
              <div
                key={chat.id}
                onClick={() => {
                  if (!isEditing) {
                    onSelectChat(chat.id);
                    onClose();
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (!isEditing && (event.key === "Enter" || event.key === " ")) {
                    event.preventDefault();
                    onSelectChat(chat.id);
                    onClose();
                  }
                }}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition cursor-pointer ${
                  isActive
                    ? "bg-zinc-800/90 text-white"
                    : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(event) => submitRename(event, chat.id)}
                    onClick={(event) => event.stopPropagation()}
                    className="flex w-full items-center gap-1.5"
                  >
                    <input
                      autoFocus
                      type="text"
                      value={editingTitle}
                      onChange={(event) => setEditingTitle(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") cancelEditing();
                      }}
                      maxLength={100}
                      className="min-w-0 flex-1 rounded-lg border border-[#31b8c6]/60 bg-zinc-950 px-2 py-1 text-xs text-white outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded px-1.5 py-1 text-[11px] font-medium text-[#31b8c6] hover:bg-zinc-800"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      className="rounded px-1.5 py-1 text-[11px] text-zinc-400 hover:bg-zinc-800"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:transition sm:group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={(event) => startEditing(event, chat)}
                        title="Rename chat"
                        aria-label={`Rename ${chat.title}`}
                        className="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-700 hover:text-white"
                      >
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={(event) => confirmDelete(event, chat)}
                        title="Delete chat"
                        aria-label={`Delete ${chat.title}`}
                        className="rounded-md p-1 text-zinc-400 transition hover:bg-red-950 hover:text-red-300"
                      >
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="mt-4 border-t border-zinc-800/80 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-zinc-200">
              {user?.username || "User"}
            </p>
            <p className="truncate text-xs text-zinc-500">{user?.email || ""}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="shrink-0 rounded-lg border border-zinc-700/80 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden h-full w-72 shrink-0 overflow-hidden rounded-2xl border border-zinc-800/80 md:block">
        {sidebarContent}
      </aside>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-zinc-800">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};

export default memo(ChatSidebar);
