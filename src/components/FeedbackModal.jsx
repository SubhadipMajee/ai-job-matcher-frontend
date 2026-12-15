import { useState } from "react";

export default function FeedbackModal({ apiPost, onClose }) {
  const [category, setCategory] = useState("bug");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL || "support@jobsearchos.app";

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 5) {
      setError("Please enter at least 5 characters.");
      return;
    }
    setSending(true);
    setError("");
    try {
      await apiPost("/feedback", { category, message: trimmed });
      setSent(true);
    } catch (err) {
      setError(err?.response?.data?.detail || err?.message || "Could not send feedback.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 text-slate-200 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-serif text-white font-medium">Send Feedback</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close feedback modal"
            className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 min-w-[36px] min-h-[36px]"
          >
            ✕
          </button>
        </div>

        {sent ? (
          <div className="space-y-3 py-2">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
              ✓ Thanks for helping improve Job Search OS! Your note has been logged.
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold min-h-[44px]"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="feedback-category" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Topic
              </label>
              <select
                id="feedback-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white min-h-[44px]"
              >
                <option value="bug">Bug / Broken UI</option>
                <option value="data_quality">Job Quality / Matching</option>
                <option value="feature">Feature Request</option>
                <option value="privacy">Privacy / Account</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="feedback-message" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Message
              </label>
              <textarea
                id="feedback-message"
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us what got stuck or what would help your job search…"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 resize-none"
              />
            </div>
            {error && (
              <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                {error}
              </div>
            )}
            <div className="flex items-center justify-between gap-3 pt-1">
              <a href={`mailto:${supportEmail}`} className="text-[11px] text-slate-400 hover:text-amber-300 underline">
                Email {supportEmail}
              </a>
              <button
                type="submit"
                disabled={sending}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition disabled:opacity-50 min-h-[44px]"
              >
                {sending ? "Sending…" : "Submit Feedback"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
