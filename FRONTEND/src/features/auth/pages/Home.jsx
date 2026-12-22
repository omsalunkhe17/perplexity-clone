import React from "react";
import { Link } from "react-router";
import BrandLogo from "../../../shared/BrandLogo";
import LegalFooter from "../../../shared/LegalFooter";

const EXAMPLE_TOPICS = [
  { label: "Deep explanations", query: "How do React Server Components differ from client components?" },
  { label: "Live web research", query: "What are the latest developments in React?" },
  { label: "Technical comparisons", query: "Compare PostgreSQL and MongoDB for chat applications" },
];

const FEATURES = [
  {
    title: "Live Web Search",
    description:
      "Automatically searches the web when a question needs current information, while answering timeless concepts directly.",
  },
  {
    title: "Verified Citations",
    description:
      "Every web-backed answer pairs inline citation markers with clickable source cards so you can inspect the origin.",
  },
  {
    title: "Persistent Threads",
    description:
      "Pick up any conversation with contextual follow-ups, rolling conversation memory, and real-time streaming answers.",
  },
];

const Home = () => {
  return (
    <div className="min-h-screen bg-[#07090f] text-zinc-100">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <BrandLogo />
        <nav className="flex items-center gap-3">
          <Link
            to="/login"
            className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-300 transition hover:text-white"
          >
            Sign in
          </Link>
          <Link
            to="/register"
            className="rounded-xl bg-[#31b8c6] px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-[#45c7d4]"
          >
            Get started
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-col items-center px-6 pt-16 pb-24 text-center sm:pt-24">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#31b8c6]/30 bg-[#31b8c6]/10 px-3.5 py-1 text-xs font-medium text-[#7fe0ea]">
          AI-Powered Answer Engine
        </div>

        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-6xl">
          Ask clearly. Get answers grounded in{" "}
          <span className="text-[#31b8c6]">real sources.</span>
        </h1>

        <p className="mt-5 max-w-2xl text-base text-zinc-400 sm:text-lg">
          QueryLens combines fast tool-calling AI with live web search, streaming
          Markdown answers, and clickable citations in one clean workspace.
        </p>

        <div className="mt-9 w-full max-w-2xl rounded-2xl border border-zinc-800 bg-[#0d111a] p-2 shadow-2xl shadow-black/50">
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-left">
            <span className="truncate text-sm text-zinc-500 sm:text-base">
              Ask anything — from coding concepts to breaking news...
            </span>
            <Link
              to="/register"
              className="shrink-0 rounded-xl bg-[#31b8c6] px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-[#45c7d4]"
            >
              Start searching
            </Link>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {EXAMPLE_TOPICS.map((topic) => (
            <Link
              key={topic.label}
              to="/login"
              className="rounded-full border border-zinc-800 bg-zinc-900/50 px-3.5 py-1.5 text-xs text-zinc-300 transition hover:border-[#31b8c6]/50 hover:text-white"
            >
              {topic.label}
            </Link>
          ))}
        </div>

        <section className="mt-20 grid w-full gap-4 text-left sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <article
              key={feature.title}
              className="rounded-2xl border border-zinc-800/80 bg-[#0c1018] p-6"
            >
              <h2 className="text-base font-semibold text-white">
                {feature.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                {feature.description}
              </p>
            </article>
          ))}
        </section>
      </main>

      <LegalFooter className="border-t border-zinc-900 px-6 py-8" />
    </div>
  );
};

export default Home;
