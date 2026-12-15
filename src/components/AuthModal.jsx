import { useState, useEffect } from "react";
import { supabase, isSupabaseConfigured, supabaseUrl } from "../supabase";

function formatAuthError(err, fallback) {
  const msg = err?.message || fallback;
  const lower = msg.toLowerCase();

  if (msg === "Failed to fetch" || lower.includes("networkerror") || lower.includes("load failed")) {
    return `Unable to reach authentication server (${supabaseUrl}). Please check your internet connection and try again.`;
  }
  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please check your credentials and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Your email address is not confirmed yet. Please check your inbox for the confirmation link.";
  }
  return msg;
}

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

export default function AuthModal({
  isOpen = true,
  isRequired = false,
  initialError = null,
  onClose,
  onAuthSuccess,
  onSuccess,
  onOpenLegal,
  onForgotPassword,
}) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [consentChecked, setConsentChecked] = useState(true);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(null);
  const [error, setError] = useState(initialError);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    setError(initialError);
  }, [initialError]);

  if (isOpen === false) return null;

  const handleOAuth = async (provider) => {
    if (!isSupabaseConfigured) {
      setError("Please set VITE_SUPABASE_ANON_KEY in your .env file to enable authentication.");
      return;
    }
    setOauthLoading(provider);
    setError(null);
    setMessage(null);

    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (oauthError) throw oauthError;
    } catch (err) {
      setError(formatAuthError(err, `Failed to sign in with ${provider}`));
      setOauthLoading(null);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      setError("Please set VITE_SUPABASE_ANON_KEY in your .env file to enable authentication.");
      return;
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter a valid email address.");
      return;
    }
    if (isSignUp && !consentChecked) {
      setError("Please agree to the Privacy Policy and Terms of Service to create an account.");
      return;
    }
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (isSignUp) {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });
        if (signUpError) throw signUpError;
        if (data?.session) {
          if (onAuthSuccess) onAuthSuccess(data.session);
          if (onSuccess) onSuccess(data.session);
          if (onClose) onClose();
          return;
        }
        setMessage("Account created! Check your email for verification or sign in now.");
        setIsSignUp(false);
      } else {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) throw signInError;
        if (onAuthSuccess) onAuthSuccess(data.session);
        if (onSuccess) onSuccess(data.session);
        if (onClose) onClose();
      }
    } catch (err) {
      setError(formatAuthError(err, "Authentication failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 animate-fade-in ${
        isRequired ? "bg-[#080C14]/95" : "bg-black/80 backdrop-blur-md"
      }`}
    >
      {/* Backdrop click area (disabled when auth is required) */}
      <div className="absolute inset-0" onClick={!isRequired && onClose ? onClose : undefined} />

      {/* Modal Card */}
      <div className="relative mx-auto w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl bg-slate-900/95 border border-slate-800 p-5 sm:p-8 shadow-2xl backdrop-blur-xl text-slate-200">
        {/* Close Button (hidden when auth is required) */}
        {!isRequired && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 text-slate-300 hover:text-white text-xl p-1.5 rounded-lg hover:bg-slate-800/80 transition"
          >
            ✕
          </button>
        )}

        {/* Modal Header */}
        <div className="mb-5 sm:mb-6 pr-6 sm:pr-0">
          <div className="flex items-center gap-2 mb-2">
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 font-bold text-sm shadow-md shadow-amber-500/20 flex-shrink-0">
              ✦
            </span>
            <span className="text-xs font-semibold uppercase tracking-widest text-amber-400">
              AI Career Co-Pilot
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-serif font-medium text-white">
            {isSignUp ? "Create your workspace account" : "Sign in to your workspace"}
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Access your cloud-synced resume, saved job opportunities, and Kanban pipeline.
          </p>
        </div>

        {/* Status Alerts */}
        {error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs flex items-start gap-2">
            <span aria-hidden="true">⚠️</span>
            <span className="flex-1">{error}</span>
          </div>
        )}

        {message && (
          <div role="status" className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-xs flex items-start gap-2">
            <span aria-hidden="true">✓</span>
            <span className="flex-1">{message}</span>
          </div>
        )}

        {/* Google OAuth Section */}
        <div className="flex flex-col gap-2 mb-5">
          <button
            type="button"
            onClick={() => handleOAuth("google")}
            disabled={loading || oauthLoading !== null}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl bg-slate-950 hover:bg-slate-800/90 border border-slate-600 hover:border-slate-400 text-white text-xs font-semibold transition active:scale-[0.99] disabled:opacity-50 shadow-sm min-h-[42px]"
          >
            {oauthLoading === "google" ? (
              <span className="animate-spin text-base">⟳</span>
            ) : (
              <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
            )}
            <span>{oauthLoading === "google" ? "Connecting to Google…" : "Continue with Google"}</span>
          </button>
          <p className="text-[11px] text-slate-300 text-center">
            Signed up with Google? Use the Google button.
          </p>
        </div>

        {/* Divider */}
        <div className="relative flex items-center justify-center mb-5">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-700" />
          </div>
          <span className="relative px-3 bg-slate-900 text-[11px] uppercase tracking-wider text-slate-300 font-medium">
            or continue with email
          </span>
        </div>

        {/* Email & Password Form */}
        <form onSubmit={handleEmailSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-email" className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@work.com"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/80 transition"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-[11px] font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete={isSignUp ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-3.5 pr-10 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500/80 focus:ring-1 focus:ring-amber-500/80 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-1.5 px-2 flex items-center text-slate-300 hover:text-white transition"
              >
                <EyeIcon visible={showPassword} />
              </button>
            </div>
            {!isSignUp && (
              <div className="mt-1.5 text-right">
                <a
                  href="/forgot-password"
                  onClick={(e) => {
                    if (onForgotPassword) {
                      e.preventDefault();
                      onForgotPassword();
                    }
                  }}
                  className="text-xs font-medium text-amber-400 hover:text-amber-300 underline underline-offset-2"
                >
                  Forgot password?
                </a>
              </div>
            )}
          </div>

          {isSignUp && (
            <label className="flex items-start gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-600 bg-slate-950 text-amber-500 accent-amber-500"
              />
              <span>
                I consent to processing my email and uploaded resume for AI job matching under the{" "}
                <button
                  type="button"
                  onClick={() => onOpenLegal && onOpenLegal("privacy")}
                  className="text-amber-400 hover:text-amber-300 underline"
                >
                  Privacy Policy
                </button>{" "}
                &amp;{" "}
                <button
                  type="button"
                  onClick={() => onOpenLegal && onOpenLegal("terms")}
                  className="text-amber-400 hover:text-amber-300 underline"
                >
                  Terms
                </button>.
              </span>
            </label>
          )}

          <div className="pt-1">
            <button
              type="submit"
              disabled={loading || oauthLoading !== null}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition shadow-lg shadow-amber-500/20 active:scale-[0.99] flex items-center justify-center gap-2 min-h-[42px]"
            >
              {loading && <span className="animate-spin text-sm" aria-hidden="true">⟳</span>}
              <span>
                {loading
                  ? isSignUp ? "Creating Account…" : "Signing In…"
                  : isSignUp ? "Create Account" : "Sign In"}
              </span>
            </button>
          </div>
        </form>

        {/* Toggle Sign In / Sign Up */}
        <div className="mt-5 text-center text-xs text-slate-300">
          {isSignUp ? "Already have an account? " : "Don't have an account yet? "}
          <button
            type="button"
            onClick={() => {
              setIsSignUp(!isSignUp);
              setError(null);
              setMessage(null);
            }}
            className="text-amber-400 hover:text-amber-300 font-semibold underline underline-offset-2 ml-1"
          >
            {isSignUp ? "Sign In" : "Create Account"}
          </button>
        </div>

        {onOpenLegal && (
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-center gap-3 text-[11px] text-slate-300">
            <button type="button" onClick={() => onOpenLegal("privacy")} className="hover:text-amber-300 underline">
              Privacy Policy
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => onOpenLegal("terms")} className="hover:text-amber-300 underline">
              Terms of Service
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
