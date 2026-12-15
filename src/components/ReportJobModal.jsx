import { useState } from "react";

export default function ReportJobModal({ job, apiPost, onReported, onClose }) {
  const [reason, setReason] = useState("scam_or_fake");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!job) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const jobId = job.job_id || `${job.title}|${job.company}`.toLowerCase().replace(/\s+/g, "-");
      await apiPost("/jobs/report", {
        job_id: jobId,
        title: job.title || "",
        company: job.company || "",
        link: job.link || "",
        reason,
        details: details.trim(),
      });
      if (onReported) onReported(jobId);
      onClose();
    } catch (err) {
      setError(err?.response?.data?.detail || err?.message || "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 text-slate-200 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-serif text-white font-medium">Report Job Listing</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 min-w-[36px] min-h-[36px]"
          >
            ✕
          </button>
        </div>
        <p className="text-xs text-slate-400">
          Flagging <strong className="text-slate-200">{job.title}</strong> at{" "}
          <strong className="text-slate-200">{job.company}</strong> hides it from your results and helps us catch scams or dead links.
        </p>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="report-reason" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-white min-h-[44px]"
            >
              <option value="scam_or_fake">Fake / Scam Posting</option>
              <option value="expired">Expired / Closed Role</option>
              <option value="broken_link">Broken Apply Link</option>
              <option value="duplicate">Duplicate Listing</option>
              <option value="other">Other Issue</option>
            </select>
          </div>
          <div>
            <label htmlFor="report-details" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Optional Details
            </label>
            <textarea
              id="report-details"
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="e.g. Asked for upfront fee, 404 apply page…"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 resize-none"
            />
          </div>
          {error && (
            <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-medium min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition disabled:opacity-50 min-h-[44px]"
            >
              {submitting ? "Reporting…" : "Submit Report"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
