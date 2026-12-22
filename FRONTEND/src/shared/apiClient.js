import axios from "axios";

// Defensively strip trailing slashes and a trailing /api suffix so endpoints never become /api/api/...
export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3000"
)
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 60000,
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.code === "ECONNABORTED") {
      error.message =
        "The server is taking too long to respond. If it is waking up from idle, please try again in a moment.";
    } else if (!error.response) {
      error.message =
        "Unable to reach the server. Please check your connection and try again.";
    }
    return Promise.reject(error);
  },
);

export function sanitizeExternalUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getDomainLabel(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "source";
  }
}
