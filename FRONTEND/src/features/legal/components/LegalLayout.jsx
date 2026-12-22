import React from "react";
import { Link } from "react-router";
import BrandLogo from "../../../shared/BrandLogo";
import LegalFooter from "../../../shared/LegalFooter";

const LegalLayout = ({ title, subtitle, children }) => {
  return (
    <div className="min-h-screen bg-[#07090f] text-zinc-100">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between px-6 py-5">
        <Link to="/">
          <BrandLogo />
        </Link>
        <nav className="flex items-center gap-3 text-sm">
          <Link
            to="/login"
            className="rounded-xl px-3.5 py-2 font-medium text-zinc-300 transition hover:text-white"
          >
            Sign in
          </Link>
          <Link
            to="/"
            className="rounded-xl border border-zinc-800 px-3.5 py-2 font-medium text-zinc-200 transition hover:border-zinc-600 hover:text-white"
          >
            Home
          </Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-4xl px-6 pt-6 pb-20">
        <article className="rounded-2xl border border-zinc-800/80 bg-[#0d111a] p-6 shadow-2xl shadow-black/40 sm:p-10">
          <header className="border-b border-zinc-800 pb-6">
            <p className="text-xs font-medium uppercase tracking-wider text-[#7fe0ea]">
              QueryLens Legal Notice
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                {subtitle}
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-zinc-400">
              <span>
                <strong className="text-zinc-200">Effective date:</strong> 22
                December 2026
              </span>
              <span>
                <strong className="text-zinc-200">Last updated:</strong> 22
                December 2026
              </span>
              <span>
                <strong className="text-zinc-200">Website:</strong>{" "}
                <a
                  href="https://perplexity-clone-zeta.vercel.app"
                  className="text-[#45c7d4] hover:underline"
                >
                  perplexity-clone-zeta.vercel.app
                </a>
              </span>
            </div>
          </header>

          <div className="mt-8 space-y-8 text-sm leading-relaxed text-zinc-300 sm:text-[15px]">
            {children}
          </div>
        </article>

        <LegalFooter className="mt-10" />
      </main>
    </div>
  );
};

export const LegalSection = ({ title, children }) => (
  <section className="space-y-3">
    <h2 className="text-lg font-semibold text-white sm:text-xl">{title}</h2>
    {children}
  </section>
);

export default LegalLayout;
