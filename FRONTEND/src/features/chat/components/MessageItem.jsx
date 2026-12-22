import React, { memo, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import SourceCards from "./SourceCards";
import { getDomainLabel, sanitizeExternalUrl } from "../../../shared/apiClient";

function renderWithCitations(children, sources) {
  if (!sources || sources.length === 0) return children;

  return React.Children.map(children, (child) => {
    if (typeof child !== "string") return child;

    const parts = child.split(/(\[\d+\]|【\d+(?:†[^】]*)?】)/g);
    if (parts.length === 1) return child;

    return parts.map((part, idx) => {
      const match = part.match(/^\[(\d+)\]$/) || part.match(/^【(\d+)(?:†[^】]*)?】$/);
      if (!match) return part;

      const sourceIndex = Number(match[1]) - 1;
      const source = sources[sourceIndex];
      const safeUrl = sanitizeExternalUrl(source?.url);

      if (!safeUrl) return part;

      return (
        <a
          key={`${idx}-${match[1]}`}
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={source.title || safeUrl}
          className="mx-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#31b8c6]/20 px-1 align-super text-[10px] font-semibold text-[#7fe0ea] no-underline transition hover:bg-[#31b8c6]/35"
        >
          {match[1]}
        </a>
      );
    });
  });
}

const MessageItem = ({ message, statusText }) => {
  const [showAllSources, setShowAllSources] = useState(false);

  const safeSources = useMemo(
    () =>
      (message.sources || [])
        .map((src, idx) => ({
          ...src,
          index: idx + 1,
          safeUrl: sanitizeExternalUrl(src?.url),
        }))
        .filter((src) => Boolean(src.safeUrl)),
    [message.sources],
  );

  const markdownComponents = useMemo(
    () => ({
      h1: ({ children }) => (
        <h1 className="mb-3 mt-4 text-xl font-semibold text-white first:mt-0">
          {children}
        </h1>
      ),
      h2: ({ children }) => (
        <h2 className="mb-2 mt-4 text-lg font-semibold text-white first:mt-0">
          {children}
        </h2>
      ),
      h3: ({ children }) => (
        <h3 className="mb-1.5 mt-3 text-base font-semibold text-zinc-100 first:mt-0">
          {children}
        </h3>
      ),
      p: ({ children }) => (
        <p className="mb-3 leading-relaxed text-zinc-200 last:mb-0">
          {renderWithCitations(children, safeSources)}
        </p>
      ),
      ul: ({ children }) => (
        <ul className="mb-3 list-disc space-y-1 pl-5 text-zinc-200">{children}</ul>
      ),
      ol: ({ children }) => (
        <ol className="mb-3 list-decimal space-y-1 pl-5 text-zinc-200">
          {children}
        </ol>
      ),
      li: ({ children }) => (
        <li className="leading-relaxed">
          {renderWithCitations(children, safeSources)}
        </li>
      ),
      blockquote: ({ children }) => (
        <blockquote className="mb-3 border-l-2 border-[#31b8c6]/60 pl-4 text-zinc-300">
          {children}
        </blockquote>
      ),
      a: ({ href, children }) => {
        const safeUrl = sanitizeExternalUrl(href);
        if (!safeUrl) return <span>{children}</span>;
        return (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#45c7d4] underline decoration-[#45c7d4]/40 underline-offset-2 transition hover:decoration-[#45c7d4]"
          >
            {children}
          </a>
        );
      },
      table: ({ children }) => (
        <div className="mb-3 overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full border-collapse text-left text-sm">
            {children}
          </table>
        </div>
      ),
      th: ({ children }) => (
        <th className="border-b border-zinc-800 bg-zinc-900 px-3 py-2 font-semibold text-zinc-200">
          {children}
        </th>
      ),
      td: ({ children }) => (
        <td className="border-b border-zinc-800/70 px-3 py-2 text-zinc-300">
          {renderWithCitations(children, safeSources)}
        </td>
      ),
      code: ({ className, children }) => {
        const isBlock = Boolean(className);
        if (isBlock) {
          return <code className={className}>{children}</code>;
        }
        return (
          <code className="rounded-md bg-zinc-800/90 px-1.5 py-0.5 font-mono text-[0.9em] text-[#7fe0ea]">
            {children}
          </code>
        );
      },
      pre: ({ children }) => (
        <pre className="mb-3 overflow-x-auto rounded-xl border border-zinc-800 bg-[#05070c] p-4 font-mono text-sm text-zinc-200">
          {children}
        </pre>
      ),
    }),
    [safeSources],
  );

  if (message.role === "user") {
    return (
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm border border-zinc-700/70 bg-zinc-800/70 px-4 py-3 text-sm text-white sm:text-base">
        <p className="whitespace-pre-wrap break-words">{message.content}</p>
      </div>
    );
  }

  return (
    <article className="mr-auto w-full rounded-2xl border border-zinc-800/70 bg-[#0b0f18] p-4 sm:p-5">
      {message.isStreaming && statusText && (
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#31b8c6]/30 bg-[#31b8c6]/10 px-3 py-1 text-xs font-medium text-[#7fe0ea]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#31b8c6]" />
          <span>{statusText}</span>
        </div>
      )}

      <SourceCards sources={message.sources} />

      <div className="text-sm sm:text-base">
        {message.content ? (
          <ReactMarkdown
            components={markdownComponents}
            remarkPlugins={[remarkGfm]}
          >
            {message.content}
          </ReactMarkdown>
        ) : message.isStreaming ? (
          <div className="space-y-2 py-1">
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-zinc-800" />
            <div className="h-3.5 w-1/2 animate-pulse rounded bg-zinc-800" />
          </div>
        ) : null}

        {message.isStreaming && message.content && (
          <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-[#31b8c6] align-middle" />
        )}
      </div>

      {safeSources.length > 0 && !message.isStreaming && (
        <div className="mt-4 border-t border-zinc-800/80 pt-3">
          <button
            type="button"
            onClick={() => setShowAllSources((prev) => !prev)}
            className="text-xs font-medium text-zinc-400 transition hover:text-[#31b8c6]"
          >
            {showAllSources
              ? "Hide source details"
              : `View ${safeSources.length} source detail${safeSources.length > 1 ? "s" : ""}`}
          </button>

          {showAllSources && (
            <ul className="mt-2.5 space-y-2">
              {safeSources.map((src) => (
                <li
                  key={`detail-${src.index}-${src.safeUrl}`}
                  className="rounded-xl border border-zinc-800/70 bg-zinc-950/60 p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={src.safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[#7fe0ea] hover:underline"
                    >
                      [{src.index}] {src.title || getDomainLabel(src.safeUrl)}
                    </a>
                    <span className="shrink-0 text-[10px] text-zinc-500">
                      {getDomainLabel(src.safeUrl)}
                    </span>
                  </div>
                  {src.snippet && (
                    <p className="mt-1 line-clamp-2 text-zinc-400">
                      {src.snippet}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
};

export default memo(MessageItem);
