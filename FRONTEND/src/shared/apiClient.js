import axios from "axios";

const rawApiUrl = (import.meta.env.VITE_API_URL ?? "").trim();

// Production uses same-origin relative /api requests via the Vercel rewrite;
// local development falls back to http://localhost:3000 when VITE_API_URL is unset.
export const API_BASE_URL = rawApiUrl
  ? rawApiUrl.replace(/\/+$/, "").replace(/\/api$/i, "")
  : import.meta.env.DEV
    ? "http://localhost:3000"
    : "";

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
