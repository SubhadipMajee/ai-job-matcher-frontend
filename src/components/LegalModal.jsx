import { useState } from "react";

export default function LegalModal({ initialDoc = "privacy", onClose, user, onDeleteAccount }) {
  const [doc, setDoc] = useState(initialDoc);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL || "support@jobsearchos.app";

  const handleEraseAccount = async () => {
    if (!onDeleteAccount) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await onDeleteAccount();
    } catch (err) {
      setDeleteError(err?.response?.data?.detail || err?.message || "Failed to delete account data.");
      setDeleting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-7 text-slate-200 shadow-2xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDoc("privacy")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition min-h-[36px] ${
                doc === "privacy"
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              Privacy Policy & DPDP
            </button>
            <button
              type="button"
              onClick={() => setDoc("terms")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition min-h-[36px] ${
                doc === "terms"
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:text-white"
              }`}
            >
              Terms of Service
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal modal"
            className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 min-w-[36px] min-h-[36px]"
          >
            ✕
          </button>
        </div>

        {doc === "privacy" ? (
          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <h2 className="text-lg font-serif text-white font-medium">Privacy Policy (India DPDP Act Aligned)</h2>
            <p>
              <strong className="text-white">What we collect:</strong> Your email address for authentication and optional daily job digests; uploaded resume text and extracted skills (only persisted in Supabase if you click Sync); saved jobs, Kanban tracker notes, and feedback/job reports you submit.
            </p>
            <p>
              <strong className="text-white">How we process data:</strong> Uploaded resume text and job descriptions are sent to our AI provider (Groq) strictly to extract skills, score job matches, tailor resumes, and prepare interview guidance. Live job listings are queried via RapidAPI JSearch. Emails are delivered via Resend with one-click unsubscribe links.
            </p>
            <p>
              <strong className="text-white">Your rights (DPDP Act):</strong> You have the right to access, correct, withdraw consent (unsubscribe), or permanently erase your personal data at any time. For privacy questions or grievance redressal, contact{" "}
              <a href={`mailto:${supportEmail}`} className="text-amber-400 underline">{supportEmail}</a>.
            </p>

            {user && onDeleteAccount && (
              <div className="mt-4 p-4 rounded-xl bg-rose-500/5 border border-rose-500/30 space-y-2.5">
                <div className="text-xs font-semibold text-rose-300">Erase Account & All Saved Data</div>
                <p className="text-[11px] text-slate-300">
                  Permanently deletes your stored resume, saved jobs, searches, Kanban tracker cards, and digest preferences.
                </p>
                {deleteError && (
                  <p className="text-[11px] text-rose-300">{deleteError}</p>
                )}
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3.5 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-semibold transition min-h-[40px]"
                  >
                    Delete My Account & Data
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleEraseAccount}
                      disabled={deleting}
                      className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition disabled:opacity-50 min-h-[40px]"
                    >
                      {deleting ? "Deleting…" : "Confirm Permanent Deletion"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                      className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium min-h-[40px]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <h2 className="text-lg font-serif text-white font-medium">Terms of Service</h2>
            <p>
              Job Search OS aggregates publicly available job listings through third-party job search APIs and provides AI-assisted resume matching and tailoring tools.
            </p>
            <p>
              <strong className="text-white">No employment guarantee & verification:</strong> You are responsible for reviewing AI-generated resumes, outreach emails, and third-party job postings before applying. Never pay money or share sensitive financial/government ID details with unverified employers; use the &ldquo;Report job&rdquo; button if you spot a suspicious posting.
            </p>
            <p>
              <strong className="text-white">Acceptable use:</strong> Automated scraping, credential stuffing, or abuse of API rate limits is prohibited. Support inquiries:{" "}
              <a href={`mailto:${supportEmail}`} className="text-amber-400 underline">{supportEmail}</a>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
