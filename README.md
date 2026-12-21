# QueryLens (Perplexity-Inspired AI Search App)

Full-stack AI search and chat application built with **Node.js**, **Express 5**, **MongoDB/Mongoose**, **React 19**, **Vite**, **Redux Toolkit**, **Tailwind CSS**, **LangChain v1**, and **Tavily Web Search**.

## Features

- **Configurable AI Provider Factory**: `groq` (default: `openai/gpt-oss-120b`), optional `openai` (`gpt-4o-mini`), and optional `ollama` (`http://localhost:11434`). Never silently switches providers on failure.
- **Tool-Calling AI Agent + Tavily Search**: Uses LangChain `createAgent` + `@langchain/tavily` (`TavilySearch`, optional `TavilyExtract` via `ENABLE_TAVILY_EXTRACT=true`). General knowledge questions answer directly; current-event questions trigger web search with numbered inline citations (`[1]`, `[2]`).
- **Separate Source Metadata**: Stores verified `http`/`https` source metadata (`title`, `url`, `snippet`, `score`) separately in MongoDB `Message` documents and renders clickable source cards.
- **SSE Streaming Responses**: `POST /api/chats/message/stream` streams status updates (`thinking`, `searching`), source cards, and tokens progressively with disconnect handling and duplicate-save protection.
- **Bounded Memory + Rolling Summary**: Keeps recent message history bounded (`MAX_RECENT_MESSAGES = 8`) and updates a rolling summary on `Chat` once enough older messages accumulate.
- **Hardened Authentication**: `bcryptjs` password hashing, `httpOnly` JWT cookies (`type: "auth"`), 15-minute expiring email verification tokens (`type: "email_verification"`), resend verification, logout, rate limiting, and IDOR protection on all chat routes.
- **Modern Responsive UI**: Landing page, login, registration, email verification status page, chat history sidebar with mobile drawer, new chat, rename, delete, streaming Markdown, and safe external citation links.

## Project Structure

```text
perplexity-c/
├── BACKEND/     # Express 5, MongoDB, LangChain v1, Tavily, SSE streaming, Node tests
├── FRONTEND/    # React 19, Vite, Redux Toolkit, Tailwind CSS, Vercel SPA config
└── render.yaml  # Render backend deployment blueprint
```

## Local Setup

### 1. Backend

```bash
cd BACKEND
npm install
cp .env.example .env
```

Fill in required values in `BACKEND/.env`:
- `MONGODB_URI`
- `JWT_SECRET` (32+ random characters)
- `AI_PROVIDER` (`groq`, `openai`, or `ollama`)
- `GROQ_API_KEY` (or `OPENAI_API_KEY` / local `OLLAMA_BASE_URL`)
- `TAVILY_API_KEY`
- Gmail OAuth2 variables (`GOOGLE_USER`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`)

Start the backend:
```bash
npm run dev
```

Run backend tests:
```bash
npm test
```

### 2. Frontend

```bash
cd FRONTEND
npm install
cp .env.example .env
npm run dev
```

Frontend runs on `http://localhost:5173`, backend on `http://localhost:3000`.

## API Endpoints

### Auth (`/api/auth`)
- `POST /register` — Register user and send 15-minute verification email
- `GET /verify-email?token=...` — Verify email (redirects to frontend `/verify-email?status=...`, supports `?format=json`)
- `POST /resend-verification` — Resend verification email (rate-limited, enumeration-safe)
- `POST /login` — Login and set `httpOnly` JWT cookie
- `POST /logout` — Clear auth cookie
- `GET /get-me` — Get current authenticated user

### Chats (`/api/chats`, protected)
- `GET /` — List user's chats sorted by `updatedAt` desc
- `GET /:chatId/messages` — Retrieve ordered messages + sources for a chat
- `POST /message` — Non-streaming chat turn
- `POST /message/stream` — SSE streaming chat turn (`meta`, `status`, `sources`, `token`, `done`, `error`)
- `PATCH /:chatId` — Rename a chat
- `DELETE /delete/:chatId` — Delete a chat and its messages (ownership verified first)

### Health
- `GET /` and `GET /api/health` — Returns server status and MongoDB connectivity

## Production Deployment

1. **Database (MongoDB Atlas):** Create a cluster and copy the connection string into `MONGODB_URI`.
2. **Backend (Render):** Use `render.yaml` (or create a Node web service rooted at `BACKEND`, build `npm install`, start `npm start`, health check `/api/health`). Set `NODE_ENV=production`, `FRONTEND_URL` (your Vercel URL), `BACKEND_URL` (your Render URL), and secret keys.
3. **Frontend (Vercel):** Set root directory to `FRONTEND`, set `VITE_API_URL` to your Render backend URL, and deploy (`vercel.json` handles SPA routing).
4. **Cookies & CORS:** In production (`NODE_ENV=production`), auth cookies automatically use `Secure` + `SameSite=None` and `trust proxy` is enabled for cross-origin Vercel → Render requests.
