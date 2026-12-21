import React, { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../hook/useAuth";
import BrandLogo from "../../../shared/BrandLogo";

const STATUS_CONTENT = {
  success: {
    title: "Email verified!",
    description:
      "Your email address has been verified successfully. You can now sign in to your account.",
    tone: "emerald",
    showResend: false,
  },
  "already-verified": {
    title: "Already verified",
    description:
      "This email address is already verified. You can sign in right away.",
    tone: "teal",
    showResend: false,
  },
  expired: {
    title: "Verification link expired",
    description:
      "Your verification link has expired (links are valid for 15 minutes). Request a fresh link below.",
    tone: "amber",
    showResend: true,
  },
  invalid: {
    title: "Invalid verification link",
    description:
      "This verification link is invalid or incomplete. Request a new verification email below.",
    tone: "red",
    showResend: true,
  },
};

const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const statusParam = searchParams.get("status") || "invalid";
  const content = STATUS_CONTENT[statusParam] || STATUS_CONTENT.invalid;

  const [email, setEmail] = useState("");
  const [resendState, setResendState] = useState({ loading: false, message: "", error: "" });
  const { handleResendVerification } = useAuth();

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim()) return;
    setResendState({ loading: true, message: "", error: "" });
    const result = await handleResendVerification(email.trim());
    if (result.success) {
      setResendState({ loading: false, message: result.message, error: "" });
    } else {
      setResendState({ loading: false, message: "", error: result.error });
    }
  };

  const badgeStyles = {
    emerald: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    teal: "border-[#31b8c6]/40 bg-[#31b8c6]/10 text-[#7fe0ea]",
    amber: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    red: "border-red-500/40 bg-red-500/10 text-red-300",
  }[content.tone];

  return (
    <section className="min-h-screen bg-[#07090f] px-4 py-10 text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[85vh] w-full max-w-md flex-col items-center justify-center">
        <Link to="/" className="mb-8">
          <BrandLogo size="lg" />
        </Link>

        <div className="w-full rounded-2xl border border-zinc-800 bg-[#0d111a] p-8 text-center shadow-2xl shadow-black/50">
          <div className={`mx-auto mb-5 inline-flex rounded-full border px-3.5 py-1 text-xs font-medium ${badgeStyles}`}>
            Email verification
          </div>

          <h1 className="text-2xl font-semibold text-white">{content.title}</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
            {content.description}
          </p>

          {content.showResend && (
            <form onSubmit={handleSubmit} className="mt-6 space-y-3 text-left">
              <label htmlFor="resend-email" className="block text-sm font-medium text-zinc-300">
                Email address
              </label>
              <input
                id="resend-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950/80 px-4 py-2.5 text-zinc-100 outline-none transition focus:border-[#31b8c6]"
              />
              <button
                type="submit"
                disabled={resendState.loading}
                className="w-full rounded-xl bg-[#31b8c6] px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-[#45c7d4] disabled:opacity-50"
              >
                {resendState.loading ? "Sending..." : "Send new verification link"}
              </button>

              {resendState.message && (
                <p className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 p-3 text-xs text-emerald-200">
                  {resendState.message}
                </p>
              )}
              {resendState.error && (
                <p className="rounded-xl border border-red-500/35 bg-red-950/35 p-3 text-xs text-red-200">
                  {resendState.error}
                </p>
              )}
            </form>
          )}

          <div className="mt-6">
            <Link
              to="/login"
              className={`inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                content.showResend
                  ? "border border-zinc-700 text-zinc-200 hover:bg-zinc-800/70"
                  : "bg-[#31b8c6] text-zinc-950 hover:bg-[#45c7d4]"
              }`}
            >
              Go to sign in
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
};

export default VerifyEmail;
