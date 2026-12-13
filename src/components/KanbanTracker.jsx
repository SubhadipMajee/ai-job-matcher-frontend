import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import InterviewPrepView from "./InterviewPrepView";
import {
  countActiveApplications,
  createApplication,
  deleteApplication,
  listApplications,
  listLocalApplications,
  updateApplication,
} from "../utils/trackerStorage";

const STAGES = [
  {
    id: "saved",
    label: "Saved",
    color: "slate",
    dotClass: "bg-slate-400 ring-slate-400/20",
    countBg: "bg-slate-800 text-slate-200 border border-slate-700",
    dropHighlight: "border-slate-400/70 bg-slate-900/80 ring-2 ring-slate-400/20",
  },
  {
    id: "applied",
    label: "Applied",
    color: "sky",
    dotClass: "bg-sky-400 ring-sky-400/20",
    countBg: "bg-sky-500/15 text-sky-200 border border-sky-500/30",
    dropHighlight: "border-sky-400/70 bg-sky-950/30 ring-2 ring-sky-400/25",
  },
  {
    id: "interview",
    label: "Interviewing",
    color: "amber",
    dotClass: "bg-amber-400 ring-amber-400/20",
    countBg: "bg-amber-500/15 text-amber-200 border border-amber-500/30",
    dropHighlight: "border-amber-400/70 bg-amber-950/30 ring-2 ring-amber-400/25",
  },
  {
    id: "offer",
    label: "Offer Received",
    color: "emerald",
    dotClass: "bg-emerald-400 ring-emerald-400/20",
    countBg: "bg-emerald-500/15 text-emerald-200 border border-emerald-500/30",
    dropHighlight: "border-emerald-400/70 bg-emerald-950/30 ring-2 ring-emerald-400/25",
  },
  {
    id: "rejected",
    label: "Rejected",
    color: "rose",
    dotClass: "bg-rose-400 ring-rose-400/20",
    countBg: "bg-rose-500/15 text-rose-200 border border-rose-500/30",
    dropHighlight: "border-rose-400/70 bg-rose-950/30 ring-2 ring-rose-400/25",
  },
];

const STAGE_LABEL_BY_ID = Object.fromEntries(STAGES.map((s) => [s.id, s.label]));

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return "";
  const parsed = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getDaysInStageLabel(stageChangedAt) {
  if (!stageChangedAt) return "Today";
  const ts = new Date(stageChangedAt).getTime();
  if (Number.isNaN(ts)) return "Today";
  const days = Math.max(0, Math.floor((Date.now() - ts) / 86400000));
  if (days === 0) return "Today in stage";
  return `${days}d in stage`;
}

function getScoreBadgeClasses(score) {
  if (score >= 75) return "bg-emerald-500/15 text-emerald-300 border-emerald-500/35";
  if (score >= 50) return "bg-amber-500/15 text-amber-200 border-amber-500/35";
  return "bg-slate-800 text-slate-200 border-slate-600";
}

function isValidHttpUrl(value) {
  if (!value || !value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function useModalAccessibility(isOpen, onClose, modalRef, initialFocusRef) {
  useEffect(() => {
    if (!isOpen) return;
    const prevFocused = document.activeElement;
    const focusTimer = setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
      } else if (modalRef.current) {
        modalRef.current.focus();
      }
    }, 0);

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !modalRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      if (prevFocused && typeof prevFocused.focus === "function") {
        prevFocused.focus();
      }
    };
  }, [isOpen, onClose, modalRef, initialFocusRef]);
}

function kanbanKeyboardCoordinateGetter(event, { currentCoordinates, context }) {
  if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(event.code)) {
    return undefined;
  }

  event.preventDefault();
  const { droppableContainers, active } = context;
  if (!active || !droppableContainers) return undefined;

  const columnIds = STAGES.map((s) => s.id);
  const columnRects = columnIds
    .map((id) => ({ id, rect: droppableContainers.get(id)?.rect?.current }))
    .filter((entry) => Boolean(entry.rect));

  if (!columnRects.length) return undefined;

  let currentColIdx = columnRects.findIndex(
    ({ rect }) =>
      currentCoordinates.x >= rect.left &&
      currentCoordinates.x <= rect.right
  );
  if (currentColIdx === -1) {
    let minDist = Infinity;
    columnRects.forEach(({ rect }, idx) => {
      const centerX = rect.left + rect.width / 2;
      const dist = Math.abs(currentCoordinates.x - centerX);
      if (dist < minDist) {
        minDist = dist;
        currentColIdx = idx;
      }
    });
  }

  if (event.code === "ArrowRight") {
    const nextIdx = Math.min(columnRects.length - 1, currentColIdx + 1);
    const target = columnRects[nextIdx].rect;
    return {
      x: target.left + target.width / 2,
      y: target.top + Math.min(120, target.height / 2),
    };
  }
  if (event.code === "ArrowLeft") {
    const prevIdx = Math.max(0, currentColIdx - 1);
    const target = columnRects[prevIdx].rect;
    return {
      x: target.left + target.width / 2,
      y: target.top + Math.min(120, target.height / 2),
    };
  }
  if (event.code === "ArrowDown") {
    return { x: currentCoordinates.x, y: currentCoordinates.y + 40 };
  }
  if (event.code === "ArrowUp") {
    return { x: currentCoordinates.x, y: currentCoordinates.y - 40 };
  }
  return undefined;
}

function ApplicationModal({ isOpen, mode, initialApp, defaultStage, onClose, onSave }) {
  const modalRef = useRef(null);
  const companyInputRef = useRef(null);

  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [link, setLink] = useState("");
  const [location, setLocation] = useState("");
  const [salary, setSalary] = useState("");
  const [appliedAt, setAppliedAt] = useState(getTodayIsoDate());
  const [stage, setStage] = useState("saved");
  const [notes, setNotes] = useState("");
  const [matchScore, setMatchScore] = useState("");
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === "edit" && initialApp) {
      setCompany(initialApp.company || "");
      setTitle(initialApp.title || "");
      setLink(initialApp.link || "");
      setLocation(initialApp.location || "");
      setSalary(initialApp.salary || "");
      setAppliedAt((initialApp.applied_at || getTodayIsoDate()).slice(0, 10));
      setStage(initialApp.stage || "saved");
      setNotes(initialApp.notes || "");
      setMatchScore(
        initialApp.matchScore !== null && initialApp.matchScore !== undefined
          ? String(initialApp.matchScore)
          : ""
      );
    } else {
      setCompany("");
      setTitle("");
      setLink("");
      setLocation("");
      setSalary("");
      setAppliedAt(getTodayIsoDate());
      setStage(defaultStage || "saved");
      setNotes("");
      setMatchScore("");
    }
    setErrors({});
    setSubmitting(false);
  }, [isOpen, mode, initialApp, defaultStage]);

  useModalAccessibility(isOpen, onClose, modalRef, companyInputRef);

  if (!isOpen) return null;

  const validate = () => {
    const nextErrors = {};
    if (!company.trim()) {
      nextErrors.company = "Company name is required.";
    }
    if (!title.trim()) {
      nextErrors.title = "Role title is required.";
    }
    if (link.trim() && !isValidHttpUrl(link)) {
      nextErrors.link = "Enter a valid URL starting with http:// or https://.";
    }
    if (matchScore.trim() !== "") {
      const num = Number(matchScore);
      if (Number.isNaN(num) || num < 0 || num > 100) {
        nextErrors.matchScore = "Match score must be between 0 and 100.";
      }
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      await onSave({
        company: company.trim(),
        title: title.trim(),
        link: link.trim(),
        location: location.trim(),
        salary: salary.trim(),
        applied_at: appliedAt || getTodayIsoDate(),
        stage,
        notes: notes.trim(),
        matchScore: matchScore.trim() === "" ? null : Number(matchScore),
      });
      onClose();
    } catch (err) {
      setErrors({ submit: err?.response?.data?.detail || err?.message || "Failed to save application." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-modal-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="bg-slate-900 border border-slate-700 rounded-2xl p-4 sm:p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl relative"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute top-4 right-4 w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition"
        >
          ✕
        </button>

        <h2 id="app-modal-title" className="text-lg font-serif text-white font-semibold mb-1 pr-8">
          {mode === "edit" ? "Edit Application" : "Add Application"}
        </h2>
        <p className="text-xs text-slate-300 mb-4">
          {mode === "edit"
            ? "Update role details, stage, or interview notes."
            : "Track a new job opportunity on your Kanban pipeline."}
        </p>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tracker-company" className="block text-xs font-medium text-slate-300 mb-1">
                Company <span className="text-amber-400" aria-hidden="true">*</span>
              </label>
              <input
                ref={companyInputRef}
                id="tracker-company"
                type="text"
                required
                aria-invalid={Boolean(errors.company)}
                aria-describedby={errors.company ? "tracker-company-err" : undefined}
                placeholder="e.g. Stripe, Linear"
                value={company}
                onChange={(e) => {
                  setCompany(e.target.value);
                  if (errors.company) setErrors((p) => ({ ...p, company: undefined }));
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400"
              />
              {errors.company && (
                <p id="tracker-company-err" role="alert" className="text-[11px] text-rose-300 mt-1">
                  {errors.company}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="tracker-role" className="block text-xs font-medium text-slate-300 mb-1">
                Role <span className="text-amber-400" aria-hidden="true">*</span>
              </label>
              <input
                id="tracker-role"
                type="text"
                required
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? "tracker-role-err" : undefined}
                placeholder="e.g. Senior Backend Engineer"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400"
              />
              {errors.title && (
                <p id="tracker-role-err" role="alert" className="text-[11px] text-rose-300 mt-1">
                  {errors.title}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="tracker-link" className="block text-xs font-medium text-slate-300 mb-1">
              Job link (URL)
            </label>
            <input
              id="tracker-link"
              type="url"
              aria-invalid={Boolean(errors.link)}
              aria-describedby={errors.link ? "tracker-link-err" : undefined}
              placeholder="https://company.com/careers/role"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                if (errors.link) setErrors((p) => ({ ...p, link: undefined }));
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400"
            />
            {errors.link && (
              <p id="tracker-link-err" role="alert" className="text-[11px] text-rose-300 mt-1">
                {errors.link}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tracker-location" className="block text-xs font-medium text-slate-300 mb-1">
                Location
              </label>
              <input
                id="tracker-location"
                type="text"
                placeholder="e.g. Remote, New York"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400"
              />
            </div>

            <div>
              <label htmlFor="tracker-salary" className="block text-xs font-medium text-slate-300 mb-1">
                Salary (optional)
              </label>
              <input
                id="tracker-salary"
                type="text"
                placeholder="e.g. $150k - $185k"
                value={salary}
                onChange={(e) => setSalary(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tracker-date" className="block text-xs font-medium text-slate-300 mb-1">
                Date applied
              </label>
              <input
                id="tracker-date"
                type="date"
                value={appliedAt}
                onChange={(e) => setAppliedAt(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label htmlFor="tracker-stage" className="block text-xs font-medium text-slate-300 mb-1">
                Stage
              </label>
              <select
                id="tracker-stage"
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tracker-score" className="block text-xs font-medium text-slate-300 mb-1">
                Match score (%)
              </label>
              <input
                id="tracker-score"
                type="number"
                min="0"
                max="100"
                aria-invalid={Boolean(errors.matchScore)}
                aria-describedby={errors.matchScore ? "tracker-score-err" : undefined}
                placeholder="e.g. 84"
                value={matchScore}
                onChange={(e) => {
                  setMatchScore(e.target.value);
                  if (errors.matchScore) setErrors((p) => ({ ...p, matchScore: undefined }));
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400"
              />
              {errors.matchScore && (
                <p id="tracker-score-err" role="alert" className="text-[11px] text-rose-300 mt-1">
                  {errors.matchScore}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="tracker-notes" className="block text-xs font-medium text-slate-300 mb-1">
              Notes
            </label>
            <textarea
              id="tracker-notes"
              rows={3}
              placeholder="Recruiter contacts, interview dates, referral details..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-400"
            />
          </div>

          {errors.submit && (
            <div role="alert" className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {errors.submit}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 transition"
            >
              {submitting ? "Saving…" : mode === "edit" ? "Save Changes" : "Save Application"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeleteConfirmModal({ app, onClose, onConfirm }) {
  const modalRef = useRef(null);
  const cancelBtnRef = useRef(null);
  const [deleting, setDeleting] = useState(false);

  useModalAccessibility(Boolean(app), onClose, modalRef, cancelBtnRef);

  if (!app) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm(app);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-confirm-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="bg-slate-900 border border-slate-700 rounded-2xl p-5 w-full max-w-sm shadow-2xl"
      >
        <h2 id="delete-confirm-title" className="text-base font-semibold text-white">
          Delete application?
        </h2>
        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
          Remove <strong className="text-white">{app.title}</strong> at{" "}
          <strong className="text-white">{app.company}</strong> from your tracker? This cannot be undone.
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirm}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white transition"
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

function InterviewPrepModal({ prepState, onClose }) {
  const modalRef = useRef(null);
  const closeBtnRef = useRef(null);

  useModalAccessibility(Boolean(prepState), onClose, modalRef, closeBtnRef);

  if (!prepState) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="prep-modal-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="bg-slate-900 border border-slate-700 rounded-2xl p-4 sm:p-6 w-full max-w-2xl max-h-[88vh] overflow-y-auto shadow-2xl relative"
      >
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close interview prep sheet"
          className="absolute top-4 right-4 w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition"
        >
          ✕
        </button>

        <div className="pr-8 mb-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Interviewing Stage Triggered
          </div>
          <h2 id="prep-modal-title" className="text-lg font-serif text-white font-semibold mt-0.5">
            {prepState.app.title} — {prepState.app.company}
          </h2>
          <p className="text-[11px] text-slate-300 mt-1">
            AI Interview Prep sheet generated via /interview-prep. Automated email/calendar reminders are not configured on the backend.
          </p>
        </div>

        {prepState.loading && (
          <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
            <span className="animate-spin text-2xl text-amber-400" aria-hidden="true">⟳</span>
            <p className="text-xs text-slate-300">Generating tailored interview questions and gap strategies…</p>
          </div>
        )}

        {prepState.error && !prepState.loading && (
          <div role="alert" className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">
            {prepState.error}
          </div>
        )}

        {prepState.data && !prepState.loading && <InterviewPrepView data={prepState.data} />}
      </div>
    </div>
  );
}

function CardBody({
  app,
  stageId,
  isOverlay = false,
  isMenuOpen,
  onToggleMenu,
  onCloseMenu,
  onEdit,
  onMoveTo,
  onRequestDelete,
  onTriggerPrep,
}) {
  const companyInitial = (app.company || "C").charAt(0).toUpperCase();
  const displayDate = formatDisplayDate(app.applied_at || app.created_at);
  const daysInStage = getDaysInStageLabel(app.stageChangedAt);
  const hasMatchScore = typeof app.matchScore === "number" && !Number.isNaN(app.matchScore);

  const stopBubble = (e) => {
    e.stopPropagation();
  };

  return (
    <div className={`p-3.5 rounded-xl bg-slate-900/95 border ${isOverlay ? "border-amber-400 shadow-2xl shadow-amber-500/20 rotate-1" : "border-slate-700/80"} flex flex-col gap-2.5`}>
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div
            className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center font-bold text-xs text-amber-300 flex-shrink-0 mt-0.5"
            aria-hidden="true"
          >
            {companyInitial}
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="text-xs font-semibold text-white leading-snug break-words">
              {app.title}
            </h4>
            <div className="text-[11px] text-slate-300 truncate mt-0.5">{app.company}</div>
          </div>
        </div>

        {!isOverlay && (
          <div className="relative flex-shrink-0" onPointerDown={stopBubble} onKeyDown={stopBubble}>
            <button
              type="button"
              onClick={() => onToggleMenu(app.id)}
              aria-label={`Actions for ${app.title} at ${app.company}`}
              aria-haspopup="menu"
              aria-expanded={isMenuOpen}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 transition text-sm"
            >
              ⋮
            </button>

            {isMenuOpen && (
              <div
                role="menu"
                aria-label="Card actions"
                className="absolute right-0 top-8 z-30 w-44 rounded-xl bg-slate-950 border border-slate-700 shadow-2xl py-1.5 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu();
                    onEdit(app);
                  }}
                  className="w-full text-left px-3 py-1.5 text-slate-200 hover:bg-slate-800 hover:text-white transition"
                >
                  ✏️ Edit
                </button>
                <div className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-300 border-t border-slate-800 mt-1">
                  Move to…
                </div>
                {STAGES.filter((s) => s.id !== stageId).map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onCloseMenu();
                      onMoveTo(app, target.id);
                    }}
                    className="w-full text-left px-3 py-1.5 text-slate-200 hover:bg-slate-800 hover:text-amber-300 transition flex items-center gap-2"
                  >
                    <span className={`w-2 h-2 rounded-full ${target.dotClass.split(" ")[0]}`} aria-hidden="true" />
                    <span>{target.label}</span>
                  </button>
                ))}
                <div className="border-t border-slate-800 mt-1 pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onCloseMenu();
                      onRequestDelete(app);
                    }}
                    className="w-full text-left px-3 py-1.5 text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 transition"
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Badges: Match Score, Location, Salary */}
      {(hasMatchScore || app.location || app.salary) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {hasMatchScore && (
            <span className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded-full border ${getScoreBadgeClasses(app.matchScore)}`}>
              {app.matchScore}% Match
            </span>
          )}
          {app.location && (
            <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 truncate max-w-[150px]">
              📍 {app.location}
            </span>
          )}
          {app.salary && (
            <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-mono truncate max-w-[150px]">
              💰 {app.salary}
            </span>
          )}
        </div>
      )}

      {/* Stage notes */}
      {app.notes && (
        <p className="text-[11px] text-slate-300 bg-slate-950/70 px-2.5 py-2 rounded-lg border border-slate-800 line-clamp-2 break-words">
          {app.notes}
        </p>
      )}

      {/* Footer: Date, Days in Stage, Job Link, AI Prep */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800 text-[11px] text-slate-300">
        <div className="flex items-center gap-2 min-w-0 truncate">
          {displayDate && <span title={`Date applied / added: ${app.applied_at || app.created_at}`}>{displayDate}</span>}
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="text-slate-300">{daysInStage}</span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0" onPointerDown={stopBubble} onKeyDown={stopBubble}>
          {!isOverlay && stageId === "interview" && (
            <button
              type="button"
              onClick={() => onTriggerPrep(app)}
              className="text-[11px] text-amber-300 hover:text-amber-200 font-medium px-2 py-1 rounded-md hover:bg-amber-500/10 transition"
              title="Generate AI interview prep sheet"
            >
              🧠 Prep
            </button>
          )}
          {app.link && (
            <a
              href={app.link}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open job posting for ${app.title} at ${app.company}`}
              title="Open job posting"
              className="w-7 h-7 rounded-md flex items-center justify-center text-amber-300 hover:text-amber-200 hover:bg-slate-800 transition"
            >
              ↗
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function DraggableApplicationCard(props) {
  const { app } = props;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: app.id,
    data: { app },
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  return (
    <article
      ref={setNodeRef}
      style={style}
      role="listitem"
      aria-label={`${app.title} at ${app.company}, ${STAGE_LABEL_BY_ID[app.stage] || "Saved"}. Press Space to drag between columns.`}
      className={`kanban-card rounded-xl cursor-grab active:cursor-grabbing focus-visible:outline-none ${
        isDragging ? "opacity-35" : ""
      }`}
      {...attributes}
      {...listeners}
    >
      <CardBody {...props} />
    </article>
  );
}

function DroppableStageColumn({
  stage,
  items,
  isBoardEmpty,
  openMenuId,
  onToggleMenu,
  onCloseMenu,
  onEdit,
  onMoveTo,
  onRequestDelete,
  onTriggerPrep,
  onOpenAddForStage,
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: stage.id,
    data: { stageId: stage.id },
  });

  return (
    <div
      ref={setNodeRef}
      role="list"
      aria-label={`Column ${stage.label}, ${items.length} ${items.length === 1 ? "application" : "applications"}`}
      className={`kanban-column rounded-2xl bg-slate-950/70 border transition-colors ${
        isOver ? stage.dropHighlight : "border-slate-800/90"
      }`}
    >
      {/* Sticky Column Header */}
      <div className="kanban-column-header flex items-center justify-between px-3.5 py-3 bg-slate-950/95 backdrop-blur-sm border-b border-slate-800/80">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2.5 h-2.5 rounded-full ring-4 flex-shrink-0 ${stage.dotClass}`} aria-hidden="true" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200 truncate">
            {stage.label}
          </h2>
        </div>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-md tabular-nums ${stage.countBg}`}>
          {items.length}
        </span>
      </div>

      {/* Scrollable Column Body */}
      <div className="kanban-column-body p-3 flex flex-col gap-3">
        {items.length === 0 ? (
          isBoardEmpty && stage.id === "saved" ? (
            <div
              className={`flex-1 flex flex-col items-center justify-center text-center p-5 border border-dashed rounded-xl min-h-[180px] transition ${
                isOver ? "border-amber-400 bg-amber-500/10" : "border-slate-700 bg-slate-900/40"
              }`}
            >
              <p className="text-sm font-medium text-white mb-1">Add your first application</p>
              <p className="text-xs text-slate-300 mb-4">Start tracking roles or save matches from Job Matcher.</p>
              <button
                type="button"
                onClick={() => onOpenAddForStage("saved")}
                className="px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition"
              >
                + Add Application
              </button>
            </div>
          ) : (
            <div
              className={`flex-1 flex flex-col items-center justify-center text-center p-5 border border-dashed rounded-xl min-h-[150px] transition ${
                isOver ? "border-amber-400 bg-amber-500/10 text-amber-200" : "border-slate-700/80 text-slate-300"
              }`}
            >
              <span className="text-xs font-medium">Drag cards here</span>
            </div>
          )
        ) : (
          items.map((app) => (
            <DraggableApplicationCard
              key={app.id}
              app={app}
              stageId={stage.id}
              isMenuOpen={openMenuId === app.id}
              onToggleMenu={onToggleMenu}
              onCloseMenu={onCloseMenu}
              onEdit={onEdit}
              onMoveTo={onMoveTo}
              onRequestDelete={onRequestDelete}
              onTriggerPrep={onTriggerPrep}
            />
          ))
        )}
      </div>
    </div>
  );
}

export default function KanbanTracker({
  token,
  apiPost,
  resumeText = "",
  onRequireAuth,
  onCountChange,
}) {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [slowLoading, setSlowLoading] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [storageSource, setStorageSource] = useState("api");

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const [modalState, setModalState] = useState({
    isOpen: false,
    mode: "add",
    app: null,
    defaultStage: "saved",
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [activeDragApp, setActiveDragApp] = useState(null);

  const [toast, setToast] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [prepState, setPrepState] = useState(null);

  // Debounce search by 200ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Close card menu when clicking outside
  useEffect(() => {
    if (!openMenuId) return;
    const handleDocClick = () => setOpenMenuId(null);
    document.addEventListener("click", handleDocClick);
    return () => document.removeEventListener("click", handleDocClick);
  }, [openMenuId]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Active applications count: Saved + Applied + Interviewing ONLY
  const activeCount = useMemo(() => countActiveApplications(applications), [applications]);

  useEffect(() => {
    if (onCountChange) {
      onCountChange(activeCount);
    }
  }, [activeCount, onCountChange]);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    setSlowLoading(false);
    setOfflineMode(false);
    setFetchError("");
    const slowTimer = setTimeout(() => setSlowLoading(true), 5000);
    try {
      const { items, source } = await listApplications({ token, apiPost });
      setApplications(items);
      setStorageSource(source);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg = detail || err?.message || "Unable to load your applications.";
      const isNetworkErr = !err?.response || msg === "Network Error";
      setFetchError(
        isNetworkErr
          ? "Unable to reach the backend server. On the free tier it may take 30–60 seconds to wake up — wait a moment and click Retry, or use the offline local board."
          : msg
      );
    } finally {
      clearTimeout(slowTimer);
      setSlowLoading(false);
      setLoading(false);
    }
  }, [token, apiPost]);

  const handleUseOfflineBoard = () => {
    setApplications(listLocalApplications());
    setStorageSource("local");
    setOfflineMode(true);
    setFetchError("");
  };

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: kanbanKeyboardCoordinateGetter })
  );

  const triggerInterviewPrep = useCallback(
    async (app) => {
      if (!token) {
        setToast({
          type: "info",
          message: `Moved "${app.title}" to Interviewing. Sign in and upload a resume in Job Matcher to generate AI Interview Prep.`,
        });
        return;
      }
      if (!resumeText?.trim()) {
        setToast({
          type: "info",
          message: `Moved "${app.title}" to Interviewing. Upload a resume in Job Matcher to auto-generate AI Interview Prep (automated reminders are not available on the backend).`,
        });
        return;
      }

      setPrepState({ app, loading: true, data: null, error: "" });
      try {
        const fd = new FormData();
        fd.append("resume_text", resumeText);
        fd.append(
          "job_description",
          app.jobDescription?.trim() ||
            `Role: ${app.title}\nCompany: ${app.company}\nLocation: ${app.location || "N/A"}\nNotes: ${app.notes || ""}`
        );
        const res = await apiPost("/interview-prep", fd, {
          Authorization: `Bearer ${token}`,
        });
        setPrepState({ app, loading: false, data: res.data, error: "" });
      } catch (err) {
        setPrepState({
          app,
          loading: false,
          data: null,
          error:
            err?.response?.data?.detail ||
            err?.message ||
            "Could not generate AI Interview Prep right now.",
        });
      }
    },
    [token, resumeText, apiPost]
  );

  const effectiveToken = offlineMode ? null : token;

  const handleMoveStage = async (app, targetStage) => {
    if (!app || app.stage === targetStage) return;

    const previousApps = applications;
    const nowIso = new Date().toISOString();
    const targetLabel = STAGE_LABEL_BY_ID[targetStage] || targetStage;

    // Optimistic update
    setApplications((prev) =>
      prev.map((item) =>
        item.id === app.id
          ? { ...item, stage: targetStage, stageChangedAt: nowIso, updated_at: nowIso }
          : item
      )
    );
    setLiveAnnouncement(`Moved ${app.title} at ${app.company} to ${targetLabel}`);

    try {
      const updated = await updateApplication({
        token: effectiveToken,
        apiPost,
        currentApp: app,
        updates: { stage: targetStage, stageChangedAt: nowIso },
      });
      if (updated) {
        setApplications((prev) =>
          prev.map((item) => (item.id === app.id ? updated : item))
        );
      }
      if (targetStage === "interview") {
        triggerInterviewPrep({ ...app, stage: targetStage, stageChangedAt: nowIso });
      }
    } catch (err) {
      // Roll back optimistic move
      setApplications(previousApps);
      setLiveAnnouncement(`Failed to move ${app.title} to ${targetLabel}. Reverted.`);
      setToast({
        type: "error",
        message: `Failed to move "${app.title}" to ${targetLabel}: ${
          err?.response?.data?.detail || err?.message || "Server error"
        }`,
      });
    }
  };

  const handleSaveModal = async (formValues) => {
    if (modalState.mode === "edit" && modalState.app) {
      const current = modalState.app;
      const stageChanged = formValues.stage !== current.stage;
      const nowIso = new Date().toISOString();
      const updated = await updateApplication({
        token: effectiveToken,
        apiPost,
        currentApp: current,
        updates: {
          ...formValues,
          stageChangedAt: stageChanged ? nowIso : current.stageChangedAt,
        },
      });
      setApplications((prev) =>
        prev.map((item) => (item.id === current.id ? updated : item))
      );
      if (stageChanged) {
        const targetLabel = STAGE_LABEL_BY_ID[formValues.stage] || formValues.stage;
        setLiveAnnouncement(`Moved ${updated.title} at ${updated.company} to ${targetLabel}`);
        if (formValues.stage === "interview") {
          triggerInterviewPrep(updated);
        }
      }
    } else {
      const created = await createApplication({
        token: effectiveToken,
        apiPost,
        payload: formValues,
      });
      setApplications((prev) => [created, ...prev]);
      const targetLabel = STAGE_LABEL_BY_ID[created.stage] || created.stage;
      setLiveAnnouncement(`Added ${created.title} at ${created.company} to ${targetLabel}`);
      if (created.stage === "interview") {
        triggerInterviewPrep(created);
      }
    }
  };

  const handleDeleteConfirm = async (app) => {
    const previousApps = applications;
    setApplications((prev) => prev.filter((item) => item.id !== app.id));
    try {
      await deleteApplication({ token: effectiveToken, apiPost, app });
      setLiveAnnouncement(`Deleted ${app.title} at ${app.company}`);
    } catch (err) {
      setApplications(previousApps);
      setToast({
        type: "error",
        message: `Failed to delete "${app.title}": ${err?.response?.data?.detail || err?.message || "Server error"}`,
      });
    }
  };

  const handleDragStart = (event) => {
    const dragged = event.active?.data?.current?.app || null;
    setActiveDragApp(dragged);
    setOpenMenuId(null);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveDragApp(null);
    if (!over) return;

    const draggedApp = active?.data?.current?.app;
    const targetStageId = over.id;
    if (!draggedApp || !STAGE_LABEL_BY_ID[targetStageId]) return;
    if (draggedApp.stage !== targetStageId) {
      handleMoveStage(draggedApp, targetStageId);
    }
  };

  const handleDragCancel = () => {
    setActiveDragApp(null);
  };

  const filteredApps = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return applications;
    return applications.filter(
      (app) =>
        (app.title || "").toLowerCase().includes(q) ||
        (app.company || "").toLowerCase().includes(q) ||
        (app.notes || "").toLowerCase().includes(q)
    );
  }, [applications, debouncedQuery]);

  const isBoardEmpty = applications.length === 0;
  const isSearchEmpty = Boolean(debouncedQuery.trim()) && filteredApps.length === 0;

  return (
    <section className="flex flex-col gap-4 min-w-0" aria-label="Application Tracker">
      {/* Screen reader live region for card moves */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Single Title, Subtitle, Active Badge, Search & Add Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-800/80">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg sm:text-xl font-serif text-white font-medium tracking-tight">
              Application Tracker
            </h1>
            <span
              title="Counts applications in Saved, Applied, and Interviewing stages"
              className="text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 px-2.5 py-0.5 rounded-full"
            >
              {activeCount} Active Application{activeCount === 1 ? "" : "s"}
            </span>
          </div>
          <p className="text-xs text-slate-300 mt-1">
            Drag cards across stages to track your applications and trigger AI interview reminders &amp; prep sheets
          </p>
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto flex-shrink-0">
          <div className="relative flex-1 lg:w-64">
            <input
              type="text"
              aria-label="Search applications by role, company, or notes"
              placeholder="Search role, company, notes…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-3 pr-8 py-2 text-xs text-white placeholder-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white text-xs px-1"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setModalState({
                isOpen: true,
                mode: "add",
                app: null,
                defaultStage: "saved",
              })
            }
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition shadow-sm whitespace-nowrap"
          >
            <span aria-hidden="true">+</span>
            <span>Add Application</span>
          </button>
        </div>
      </div>

      {/* Offline / Local fallback notice */}
      {(!token || offlineMode) && (
        <div className="flex items-center justify-between flex-wrap gap-2 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
          <span>
            {offlineMode
              ? "Offline local mode active — changes are saved in your browser. Click Reconnect to sync with the backend."
              : `Using browser local storage (${storageSource === "local" ? "cards persist locally" : "demo mode"}). Sign in to sync across devices.`}
          </span>
          {offlineMode ? (
            <button
              type="button"
              onClick={fetchApplications}
              className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 transition text-xs"
            >
              ↺ Reconnect
            </button>
          ) : (
            onRequireAuth && (
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 transition text-xs"
              >
                Sign In
              </button>
            )
          )}
        </div>
      )}

      {/* Toast Notification (Error rollback / Info) */}
      {toast && (
        <div
          role={toast.type === "error" ? "alert" : "status"}
          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs ${
            toast.type === "error"
              ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
              : "bg-amber-500/10 border-amber-500/35 text-amber-200"
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-200 hover:text-white px-1.5 py-0.5 rounded"
          >
            ✕
          </button>
        </div>
      )}

      {/* Initial Fetch Loading Skeleton */}
      {loading && (
        <div className="flex flex-col gap-3">
          {slowLoading && (
            <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
              <span className="animate-spin" aria-hidden="true">⟳</span>
              <span>Server is waking up — this can take 30–60 seconds on the free tier…</span>
            </div>
          )}
          <div className="kanban-board" aria-label="Loading application columns">
            {STAGES.map((stage) => (
              <div key={stage.id} className="kanban-column rounded-2xl bg-slate-950/70 border border-slate-800/90 p-3 space-y-3 animate-pulse">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="h-3.5 w-24 bg-slate-800 rounded" />
                  <div className="h-5 w-7 bg-slate-800 rounded" />
                </div>
                <div className="h-24 bg-slate-900 rounded-xl border border-slate-800" />
                <div className="h-24 bg-slate-900 rounded-xl border border-slate-800" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Initial Fetch Error Card */}
      {!loading && fetchError && (
        <div role="alert" className="surface-card p-6 border border-rose-500/35 bg-rose-500/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Could not load Application Tracker</h2>
            <p className="text-xs text-slate-300 mt-1">{fetchError}</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={handleUseOfflineBoard}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition"
            >
              Use Offline Board
            </button>
            <button
              type="button"
              onClick={fetchApplications}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
            >
              ↺ Retry
            </button>
          </div>
        </div>
      )}

      {/* Search Empty State */}
      {!loading && !fetchError && isSearchEmpty && (
        <div className="surface-card p-10 flex flex-col items-center justify-center text-center gap-3">
          <div className="text-3xl" aria-hidden="true">🔍</div>
          <h2 className="text-sm font-semibold text-white">
            No matches for &ldquo;{debouncedQuery.trim()}&rdquo;
          </h2>
          <p className="text-xs text-slate-300">
            Try a different role, company, or note keyword.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline"
          >
            Clear search
          </button>
        </div>
      )}

      {/* 5-Column Kanban Board */}
      {!loading && !fetchError && !isSearchEmpty && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="kanban-board">
            {STAGES.map((stage) => {
              const items = filteredApps.filter((a) => (a.stage || "saved") === stage.id);
              return (
                <DroppableStageColumn
                  key={stage.id}
                  stage={stage}
                  items={items}
                  isBoardEmpty={isBoardEmpty}
                  openMenuId={openMenuId}
                  onToggleMenu={(id) => setOpenMenuId((prev) => (prev === id ? null : id))}
                  onCloseMenu={() => setOpenMenuId(null)}
                  onEdit={(app) =>
                    setModalState({
                      isOpen: true,
                      mode: "edit",
                      app,
                      defaultStage: app.stage || "saved",
                    })
                  }
                  onMoveTo={handleMoveStage}
                  onRequestDelete={(app) => setDeleteTarget(app)}
                  onTriggerPrep={triggerInterviewPrep}
                  onOpenAddForStage={(stageId) =>
                    setModalState({
                      isOpen: true,
                      mode: "add",
                      app: null,
                      defaultStage: stageId,
                    })
                  }
                />
              );
            })}
          </div>

          <DragOverlay>
            {activeDragApp ? (
              <div className="w-[260px]">
                <CardBody
                  app={activeDragApp}
                  stageId={activeDragApp.stage || "saved"}
                  isOverlay={true}
                  isMenuOpen={false}
                  onToggleMenu={() => {}}
                  onCloseMenu={() => {}}
                  onEdit={() => {}}
                  onMoveTo={() => {}}
                  onRequestDelete={() => {}}
                  onTriggerPrep={() => {}}
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* Add / Edit Modal */}
      <ApplicationModal
        isOpen={modalState.isOpen}
        mode={modalState.mode}
        initialApp={modalState.app}
        defaultStage={modalState.defaultStage}
        onClose={() => setModalState((p) => ({ ...p, isOpen: false }))}
        onSave={handleSaveModal}
      />

      {/* Delete Confirmation Modal */}
      <DeleteConfirmModal
        app={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />

      {/* AI Interview Prep Modal */}
      <InterviewPrepModal
        prepState={prepState}
        onClose={() => setPrepState(null)}
      />
    </section>
  );
}
