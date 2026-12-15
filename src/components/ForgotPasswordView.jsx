import { useState } from "react";
import { supabase, isSupabaseConfigured, supabaseUrl } from "../supabase";

export default function ForgotPasswordView({ onBackToSignIn }) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setError("Please set VITE_SUPABASE_ANON_KEY in your .env file to enable password reset.");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }

    setLoading(true);
    setError(null);
    setSubmitted(false);

    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (resetError) {
        const msg = (resetError.message || "").toLowerCase();
        if (msg === "failed to fetch" || msg.includes("networkerror") || msg.includes("load failed")) {
          throw resetError;
        }
      }
      setSubmitted(true);
    } catch {
      setError(
        `Unable to reach authentication server (${supabaseUrl}). Please check your internet connection and try again.`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080C14] text-slate-200 flex items-center justify-center p-4">
      <div className="mx-auto w-full max-w-md rounded-2xl bg-slate-900/95 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 font-bold text-sm shadow-md shadow-amber-500/20 flex-shrink-0">
              ✦
            </span>
            <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              AI Career Co-Pilot
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-serif font-medium text-white">
            Reset your password
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Enter your account email and we&apos;ll send you a password reset link.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2">
            <span aria-hidden="true">⚠️</span>
            <span className="flex-1">{error}</span>
          </div>
        )}

        {submitted && (
          <div role="status" className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-xs flex items-start gap-2">
            <span aria-hidden="true">✓</span>
            <span className="flex-1">If that email exists, we&apos;ve sent a reset link.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="forgot-email" className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Email Address
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@work.com"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/80 transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 min-h-[42px]"
          >
            {loading && <span className="animate-spin text-sm" aria-hidden="true">⟳</span>}
            <span>{loading ? "Sending reset link…" : "Send reset link"}</span>
          </button>
        </form>

        <div className="mt-5 text-center">
          <a
            href="/"
            onClick={(e) => {
              if (onBackToSignIn) {
                e.preventDefault();
                onBackToSignIn();
              }
            }}
            className="text-xs font-semibold text-amber-400 hover:text-amber-300 underline underline-offset-2"
          >
            Back to sign in
          </a>
        </div>
      </div>
    </div>
  );
}
