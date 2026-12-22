import React, { memo } from "react";
import { getDomainLabel, sanitizeExternalUrl } from "../../../shared/apiClient";

const SourceCards = ({ sources = [] }) => {
  const safeSources = sources
    .map((source, index) => ({
      ...source,
      index: index + 1,
      safeUrl: sanitizeExternalUrl(source?.url),
    }))
    .filter((source) => Boolean(source.safeUrl));

  if (safeSources.length === 0) return null;

  return (
    <div className="mb-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
        <span>Sources</span>
        <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-300">
          {safeSources.length}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {safeSources.map((source) => (
          <a
            key={`${source.index}-${source.safeUrl}`}
            href={source.safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#0d121d] p-3 text-left transition hover:border-[#31b8c6]/50 hover:bg-[#111827]"
          >
            <p className="line-clamp-2 text-xs font-medium text-zinc-200 transition group-hover:text-white">
              {source.title || getDomainLabel(source.safeUrl)}
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#31b8c6]/20 text-[10px] font-semibold text-[#7fe0ea]">
                {source.index}
              </span>
              <span className="truncate">{getDomainLabel(source.safeUrl)}</span>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
};

export default memo(SourceCards);
