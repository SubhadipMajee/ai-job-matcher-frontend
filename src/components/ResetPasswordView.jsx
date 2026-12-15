import { useState } from "react";
import { supabase, isSupabaseConfigured, supabaseUrl } from "../supabase";

function EyeIcon({ visible }) {
  return visible ? (
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function ResetPasswordView({ isRecoveryReady, onGoToForgotPassword, onResetComplete }) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setError("Please set VITE_SUPABASE_ANON_KEY in your .env file to update your password.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setSuccess(true);
      setTimeout(() => {
        if (onResetComplete) onResetComplete();
      }, 1500);
    } catch (err) {
      const msg = err?.message || "Could not update password.";
      const lower = msg.toLowerCase();
      if (msg === "Failed to fetch" || lower.includes("networkerror") || lower.includes("load failed")) {
        setError(`Unable to reach authentication server (${supabaseUrl}). Please check your internet connection.`);
      } else {
        setError(msg);
      }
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
            Set a new password
          </h1>
        </div>

        {!isRecoveryReady ? (
          <div className="space-y-4">
            <div role="alert" className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs leading-relaxed">
              This reset link is invalid or expired
            </div>
            <a
              href="/forgot-password"
              onClick={(e) => {
                if (onGoToForgotPassword) {
                  e.preventDefault();
                  onGoToForgotPassword();
                }
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition flex items-center justify-center min-h-[42px]"
            >
              Request a new reset link
            </a>
          </div>
        ) : success ? (
          <div className="space-y-4">
            <div role="status" className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-xs">
              ✓ Password updated successfully! Redirecting you to the workspace…
            </div>
            <button
              type="button"
              onClick={() => onResetComplete && onResetComplete()}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition min-h-[42px]"
            >
              Continue to workspace
            </button>
          </div>
        ) : (
          <>
            <p className="text-xs text-slate-300 mb-4">
              Choose a new password of at least 8 characters for your account.
            </p>

            {error && (
              <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2">
                <span aria-hidden="true">⚠️</span>
                <span className="flex-1">{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reset-new-password" className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-3.5 pr-10 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/80 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide new password" : "Show new password"}
                    className="absolute inset-y-0 right-1.5 px-2 flex items-center text-slate-300 hover:text-white transition"
                  >
                    <EyeIcon visible={showPassword} />
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="reset-confirm-password" className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    id="reset-confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-3.5 pr-10 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/80 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    className="absolute inset-y-0 right-1.5 px-2 flex items-center text-slate-300 hover:text-white transition"
                  >
                    <EyeIcon visible={showConfirmPassword} />
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 min-h-[42px]"
              >
                {loading && <span className="animate-spin text-sm" aria-hidden="true">⟳</span>}
                <span>{loading ? "Updating password…" : "Update password"}</span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
