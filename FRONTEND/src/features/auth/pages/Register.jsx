import React, { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../hook/useAuth";
import { useSelector } from "react-redux";
import BrandLogo from "../../../shared/BrandLogo";
import GoogleAuthButton from "../components/GoogleAuthButton";
import LegalFooter from "../../../shared/LegalFooter";

const Register = () => {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [resendState, setResendState] = useState({ loading: false, message: "", error: "" });

  const user = useSelector((state) => state.auth.user);
  const initializing = useSelector((state) => state.auth.initializing);
  const loading = useSelector((state) => state.auth.loading);
  const error = useSelector((state) => state.auth.error);

  const { handleRegister, handleResendVerification, clearError } = useAuth();

  useEffect(() => {
    clearError();
  }, [clearError]);

  const submitForm = async (event) => {
    event.preventDefault();
    setSuccessMessage("");
    setResendState({ loading: false, message: "", error: "" });

    const submittedEmail = email.trim();
    const result = await handleRegister({
      username: username.trim(),
      email: submittedEmail,
      password,
    });

    if (result?.success) {
      setRegisteredEmail(submittedEmail);
      setSuccessMessage(
        result.message ||
          "Registration successful! Please check your email to verify your account.",
      );
      setUsername("");
      setEmail("");
      setPassword("");
    }
  };

  const onResend = async () => {
    if (!registeredEmail) return;
    setResendState({ loading: true, message: "", error: "" });
    const result = await handleResendVerification(registeredEmail);
    if (result.success) {
      setResendState({ loading: false, message: result.message, error: "" });
    } else {
      setResendState({ loading: false, message: "", error: result.error });
    }
  };

  if (!initializing && user) {
    return <Navigate to="/" replace />;
  }

  return (
    <section className="min-h-screen bg-[#07090f] px-4 py-10 text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[85vh] w-full max-w-5xl flex-col items-center justify-center">
        <Link to="/" className="mb-8">
          <BrandLogo size="lg" />
        </Link>

        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#0d111a] p-8 shadow-2xl shadow-black/50">
          <h1 className="text-2xl font-semibold text-white">Create account</h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Register to start asking source-backed questions.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/35 bg-red-950/35 p-3 text-sm text-red-200">
              {error}
            </div>
          )}

          {successMessage && (
            <div className="mt-4 rounded-xl border border-emerald-500/35 bg-emerald-950/35 p-3 text-sm text-emerald-200">
              <p>{successMessage}</p>
              {registeredEmail && (
                <button
                  type="button"
                  onClick={onResend}
                  disabled={resendState.loading}
                  className="mt-2 font-semibold text-[#31b8c6] underline underline-offset-2 transition hover:text-[#45c7d4] disabled:opacity-50"
                >
                  {resendState.loading ? "Sending..." : "Didn't receive it? Resend email"}
                </button>
              )}
            </div>
          )}

          {resendState.message && (
            <div className="mt-3 rounded-xl border border-[#31b8c6]/30 bg-[#31b8c6]/10 p-3 text-xs text-[#7fe0ea]">
              {resendState.message}
            </div>
          )}

          {resendState.error && (
            <div className="mt-3 rounded-xl border border-red-500/35 bg-red-950/35 p-3 text-xs text-red-200">
              {resendState.error}
            </div>
          )}

          <div className="mt-6">
            <GoogleAuthButton label="Continue with Google" />
          </div>

          <div className="my-5 flex items-center gap-3 text-xs text-zinc-500">
            <div className="h-px flex-1 bg-zinc-800" />
            <span>or register with email</span>
            <div className="h-px flex-1 bg-zinc-800" />
          </div>

          <form onSubmit={submitForm} className="space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-sm font-medium text-zinc-300"
              >
                Username
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="letters, numbers, underscores"
                required
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950/80 px-4 py-2.5 text-zinc-100 outline-none transition focus:border-[#31b8c6] focus:shadow-[0_0_0_3px_rgba(49,184,198,0.2)]"
              />
            </div>

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-sm font-medium text-zinc-300"
              >
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950/80 px-4 py-2.5 text-zinc-100 outline-none transition focus:border-[#31b8c6] focus:shadow-[0_0_0_3px_rgba(49,184,198,0.2)]"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-zinc-300"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
                minLength={6}
                required
                className="w-full rounded-xl border border-zinc-700/80 bg-zinc-950/80 px-4 py-2.5 text-zinc-100 outline-none transition focus:border-[#31b8c6] focus:shadow-[0_0_0_3px_rgba(49,184,198,0.2)]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#31b8c6] px-4 py-2.5 font-semibold text-zinc-950 transition hover:bg-[#45c7d4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Creating account..." : "Create account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-zinc-400">
            Already have an account?{" "}
            <Link
              to="/login"
              className="font-semibold text-[#31b8c6] transition hover:text-[#45c7d4]"
            >
              Sign in
            </Link>
          </p>
        </div>

        <LegalFooter className="mt-8" />
      </div>
    </section>
  );
};

export default Register;
