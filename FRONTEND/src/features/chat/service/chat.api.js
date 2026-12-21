import { API_BASE_URL, api } from "../../../shared/apiClient";

export const sendMessage = async ({ message, chatId }) => {
  const response = await api.post("/api/chats/message", {
    message,
    chat: chatId || null,
  });
  return response.data;
};

export const getChats = async () => {
  const response = await api.get("/api/chats");
  return response.data;
};

export const getMessages = async (chatId) => {
  const response = await api.get(`/api/chats/${chatId}/messages`);
  return response.data;
};

export const renameChat = async ({ chatId, title }) => {
  const response = await api.patch(`/api/chats/${chatId}`, { title });
  return response.data;
};

export const deleteChat = async (chatId) => {
  const response = await api.delete(`/api/chats/delete/${chatId}`);
  return response.data;
};

/**
 * Streams an AI response over Server-Sent Events (SSE) using fetch.
 */
export async function streamMessage({
  message,
  chatId,
  signal,
  onMeta,
  onStatus,
  onSources,
  onToken,
  onDone,
  onError,
}) {
  const response = await fetch(`${API_BASE_URL}/api/chats/message/stream`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      message,
      chat: chatId || null,
    }),
    signal,
  });

  if (!response.ok) {
    let errorMessage = "Failed to send message";
    try {
      const errData = await response.json();
      errorMessage =
        errData?.message || errData?.errors?.[0]?.msg || errorMessage;
    } catch {
      // Fallback to default message if body is not JSON.
    }
    throw new Error(errorMessage);
  }

  if (!response.body) {
    throw new Error("Streaming is not supported in this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchEvent = (rawBlock) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = "message";
    const dataLines = [];

    for (const line of lines) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;

    let payload;
    try {
      payload = JSON.parse(dataLines.join("\n"));
    } catch {
      return;
    }

    if (eventName === "meta") onMeta?.(payload);
    else if (eventName === "status") onStatus?.(payload);
    else if (eventName === "sources") onSources?.(payload);
    else if (eventName === "token") onToken?.(payload);
    else if (eventName === "done") onDone?.(payload);
    else if (eventName === "error") onError?.(payload);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || "";

    for (const block of parts) {
      dispatchEvent(block);
    }
  }

  if (buffer.trim()) {
    dispatchEvent(buffer);
  }
}
