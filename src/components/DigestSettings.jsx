import { useState, useEffect, useMemo, useCallback } from "react";
import {
  COMMON_JOB_ROLES,
  COMMON_LOCATIONS,
  DEFAULT_MIN_MATCH_SCORE,
} from "../utils/constants";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PRESET_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function getBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function normalizeRoleLabel(raw) {
  const cleaned = (raw || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((word) => {
      if (word.length <= 2 && word === word.toUpperCase()) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

function formatUtcCronInTimezone(timeZone) {
  try {
    const sample = new Date(Date.UTC(2026, 0, 15, 7, 0, 0));
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(sample);
  } catch {
    return "7:00 AM UTC";
  }
}

function getNextCronRunLabel(timeZone) {
  const now = new Date();
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 7, 0, 0)
  );
  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(next);
  } catch {
    return next.toUTCString();
  }
}

function formatTimestampInTimezone(isoStr, timeZone) {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(dt);
  } catch {
    return dt.toLocaleString();
  }
}

function makeSnapshot({
  email,
  roles,
  location,
  minScore,
  active,
  timezone,
  deliveryTimeUtc,
  keywordOnly,
}) {
  return JSON.stringify({
    email: (email || "").trim().toLowerCase(),
    roles: roles || [],
    location: (location || "").trim(),
    minScore: Number(minScore),
    active: Boolean(active),
    timezone: timezone || "UTC",
    deliveryTimeUtc: deliveryTimeUtc || "07:00",
    keywordOnly: Boolean(keywordOnly),
  });
}

export default function DigestSettings({
  userEmail,
  resumeSkills = [],
  resumeFileName = "",
  token,
  apiPost,
  onGoToMatcher,
}) {
  const detectedTz = useMemo(() => getBrowserTimezone(), []);
  const timezoneOptions = useMemo(() => {
    const set = new Set([detectedTz, ...PRESET_TIMEZONES]);
    return Array.from(set);
  }, [detectedTz]);

  const hasResume = Boolean((resumeSkills && resumeSkills.length > 0) || resumeFileName);

  // Form state
  const [email, setEmail] = useState(userEmail || "");
  const [roles, setRoles] = useState([]);
  const [roleInput, setRoleInput] = useState("");
  const [location, setLocation] = useState("");
  const [minScore, setMinScore] = useState(DEFAULT_MIN_MATCH_SCORE);
  const [active, setActive] = useState(true);
  const [timezone, setTimezone] = useState(detectedTz);
  const [deliveryTimeUtc, setDeliveryTimeUtc] = useState("07:00");
  const [keywordOnly, setKeywordOnly] = useState(false);

  // Server & UX state
  const [loadingPrefs, setLoadingPrefs] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savedSetting, setSavedSetting] = useState(null);
  const [savedSnapshot, setSavedSnapshot] = useState("");

  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState("");
  const [saveError, setSaveError] = useState("");

  const [resendingVerify, setResendingVerify] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [testCooldown, setTestCooldown] = useState(0);
  const [testFeedback, setTestFeedback] = useState(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const localDeliveryLabel = useMemo(
    () => formatUtcCronInTimezone(timezone),
    [timezone]
  );

  // Cooldown timer for Send Test Email
  useEffect(() => {
    if (testCooldown <= 0) return undefined;
    const timer = setTimeout(() => setTestCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [testCooldown]);

  const applyLoadedSetting = useCallback(
    (setting) => {
      if (!setting) {
        const initialEmail = userEmail || "";
        setSavedSetting(null);
        setEmail(initialEmail);
        setRoles([]);
        setLocation("");
        setMinScore(DEFAULT_MIN_MATCH_SCORE);
        setActive(true);
        setTimezone(detectedTz);
        setDeliveryTimeUtc("07:00");
        setKeywordOnly(false);
        setSavedSnapshot(
          makeSnapshot({
            email: initialEmail,
            roles: [],
            location: "",
            minScore: DEFAULT_MIN_MATCH_SCORE,
            active: true,
            timezone: detectedTz,
            deliveryTimeUtc: "07:00",
            keywordOnly: false,
          })
        );
        return;
      }

      const loadedRoles =
        Array.isArray(setting.roles) && setting.roles.length > 0
          ? setting.roles.map(normalizeRoleLabel).filter(Boolean).slice(0, 5)
          : (setting.job_query || "")
              .split(",")
              .map(normalizeRoleLabel)
              .filter(Boolean)
              .slice(0, 5);
      const loadedTz = setting.timezone || detectedTz;
      const loadedScore =
        typeof setting.min_score === "number" ? setting.min_score : DEFAULT_MIN_MATCH_SCORE;
      const loadedActive = setting.active ?? true;
      const loadedKeywordOnly = Boolean(setting.keyword_only);
      const loadedEmail = setting.email || userEmail || "";
      const loadedLocation = setting.location || "";
      const loadedDelivery = setting.delivery_time_utc || "07:00";

      setSavedSetting(setting);
      setEmail(loadedEmail);
      setRoles(loadedRoles);
      setLocation(loadedLocation);
      setMinScore(loadedScore);
      setActive(loadedActive);
      setTimezone(loadedTz);
      setDeliveryTimeUtc(loadedDelivery);
      setKeywordOnly(loadedKeywordOnly);
      setSavedSnapshot(
        makeSnapshot({
          email: loadedEmail,
          roles: loadedRoles,
          location: loadedLocation,
          minScore: loadedScore,
          active: loadedActive,
          timezone: loadedTz,
          deliveryTimeUtc: loadedDelivery,
          keywordOnly: loadedKeywordOnly,
        })
      );
    },
    [userEmail, detectedTz]
  );

  const loadPreferences = useCallback(async () => {
    if (!token || !apiPost) {
      setLoadingPrefs(false);
      applyLoadedSetting(null);
      return;
    }
    setLoadingPrefs(true);
    setLoadError("");
    try {
      const res = await apiPost(
        "/digest",
        null,
        { Authorization: `Bearer ${token}` },
        "GET"
      );
      applyLoadedSetting(res?.data?.setting || null);
    } catch (err) {
      setLoadError(
        err?.response?.data?.detail ||
          err?.message ||
          "Could not load saved digest preferences."
      );
    } finally {
      setLoadingPrefs(false);
    }
  }, [token, apiPost, applyLoadedSetting]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  const currentSnapshot = useMemo(
    () =>
      makeSnapshot({
        email,
        roles,
        location,
        minScore,
        active,
        timezone,
        deliveryTimeUtc,
        keywordOnly,
      }),
    [email, roles, location, minScore, active, timezone, deliveryTimeUtc, keywordOnly]
  );

  const isDirty = Boolean(savedSnapshot) && currentSnapshot !== savedSnapshot;

  const markEdited = () => {
    if (saveSuccess) setSaveSuccess("");
    if (saveError) setSaveError("");
  };

  const addRole = (rawRole) => {
    const normalized = normalizeRoleLabel(rawRole);
    if (!normalized) return;
    if (roles.some((r) => r.toLowerCase() === normalized.toLowerCase())) {
      setRoleInput("");
      return;
    }
    if (roles.length >= 5) {
      setFieldErrors((p) => ({ ...p, roles: "Maximum of 5 target roles allowed." }));
      return;
    }
    setRoles((prev) => [...prev, normalized]);
    setRoleInput("");
    setFieldErrors((p) => ({ ...p, roles: undefined }));
    markEdited();
  };

  const removeRole = (roleToRemove) => {
    setRoles((prev) => prev.filter((r) => r !== roleToRemove));
    setFieldErrors((p) => ({ ...p, roles: undefined }));
    markEdited();
  };

  const handleRoleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (roleInput.trim()) {
        addRole(roleInput);
      }
    } else if (e.key === "Backspace" && !roleInput && roles.length > 0) {
      removeRole(roles[roles.length - 1]);
    }
  };

  const validateForm = (effectiveRoles) => {
    const errs = {};
    if (!EMAIL_RE.test(email.trim())) {
      errs.email = "Enter a valid email address (e.g. name@example.com).";
    }
    if (effectiveRoles.length === 0) {
      errs.roles = "Add at least one target role (up to 5).";
    }
    if (!hasResume && !keywordOnly) {
      errs.resume = "Upload a resume in Job Matcher or enable keyword-only mode below.";
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();

    // Commit pending role text if user typed without pressing Enter
    let effectiveRoles = [...roles];
    if (roleInput.trim()) {
      const normalized = normalizeRoleLabel(roleInput);
      if (
        normalized &&
        !effectiveRoles.some((r) => r.toLowerCase() === normalized.toLowerCase()) &&
        effectiveRoles.length < 5
      ) {
        effectiveRoles.push(normalized);
        setRoles(effectiveRoles);
        setRoleInput("");
      }
    }

    if (!validateForm(effectiveRoles)) return;

    setSaving(true);
    setSaveError("");
    setSaveSuccess("");

    try {
      const res = await apiPost("/digest", {
        email: email.trim(),
        roles: effectiveRoles,
        location: location.trim(),
        min_score: Number(minScore),
        skills: resumeSkills || [],
        active,
        timezone,
        delivery_time_utc: deliveryTimeUtc,
        keyword_only: keywordOnly,
      }, {
        Authorization: `Bearer ${token}`,
      });

      const saved = res?.data?.setting;
      if (saved) {
        applyLoadedSetting(saved);
      }

      const verifyNote = res?.data?.verification_email_sent
        ? " Check your inbox to verify your email address."
        : res?.data?.verification_warning
          ? ` (Verification email unavailable: ${res.data.verification_warning})`
          : "";
      const migrationNote = res?.data?.schema_migration_needed
        ? " Note: run the Supabase SQL column migration to persist verification and timezone metadata in the database."
        : "";

      setSaveSuccess(
        `Daily at ${localDeliveryLabel} (07:00 UTC cron) — preferences saved!${verifyNote}${migrationNote}`
      );
    } catch (err) {
      setSaveError(
        err?.response?.data?.detail ||
          err?.message ||
          "Failed to save digest preferences. Please retry."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerify(true);
    setTestFeedback(null);
    try {
      await apiPost("/digest/resend-verification", {}, { Authorization: `Bearer ${token}` });
      setTestFeedback({
        type: "success",
        message: `Verification email sent to ${email.trim()}.`,
      });
    } catch (err) {
      setTestFeedback({
        type: "error",
        message:
          err?.response?.data?.detail ||
          err?.message ||
          "Could not resend verification email.",
      });
    } finally {
      setResendingVerify(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTest(true);
    setTestFeedback(null);
    try {
      await apiPost("/digest/test", {}, { Authorization: `Bearer ${token}` });
      setTestCooldown(60);
      setTestFeedback({
        type: "success",
        message: `Sample digest email sent to ${savedSetting?.email || email.trim()}.`,
      });
    } catch (err) {
      setTestFeedback({
        type: "error",
        message:
          err?.response?.data?.detail ||
          err?.message ||
          "Could not send test digest email.",
      });
    } finally {
      setSendingTest(false);
    }
  };

  const handleDeleteData = async () => {
    setDeleting(true);
    setSaveError("");
    try {
      await apiPost("/digest", null, { Authorization: `Bearer ${token}` }, "DELETE");
      setConfirmDelete(false);
      setSaveSuccess("");
      setTestFeedback({ type: "success", message: "Your digest preferences and history have been deleted." });
      applyLoadedSetting(null);
    } catch (err) {
      setSaveError(
        err?.response?.data?.detail ||
          err?.message ||
          "Failed to delete digest preferences."
      );
    } finally {
      setDeleting(false);
    }
  };

  if (loadingPrefs) {
    return (
      <div className="max-w-2xl mx-auto surface-card p-6 sm:p-8 space-y-4 animate-pulse" aria-label="Loading digest preferences">
        <div className="h-6 bg-slate-800 rounded w-1/2 mx-auto" />
        <div className="h-4 bg-slate-800 rounded w-3/4 mx-auto" />
        <div className="h-11 bg-slate-900 rounded-xl border border-slate-800" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="h-11 bg-slate-900 rounded-xl border border-slate-800" />
          <div className="h-11 bg-slate-900 rounded-xl border border-slate-800" />
        </div>
        <div className="h-11 bg-slate-800 rounded-xl" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div role="alert" className="max-w-2xl mx-auto surface-card p-6 border border-rose-500/40 bg-rose-500/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-white">Failed to load Daily Digest settings</h2>
          <p className="text-xs text-slate-300 mt-1">{loadError}</p>
        </div>
        <button
          type="button"
          onClick={loadPreferences}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition flex-shrink-0"
        >
          ↺ Retry
        </button>
      </div>
    );
  }

  const isVerified = Boolean(savedSetting?.verified);
  const canSave = isDirty && !saving && (hasResume || keywordOnly);
  const lastSentLabel = savedSetting?.last_sent_at
    ? `${formatTimestampInTimezone(savedSetting.last_sent_at, timezone)} · ${savedSetting.last_sent_count ?? 0} matches`
    : "Not sent yet";
  const nextDigestLabel =
    savedSetting && !active
      ? "Paused"
      : `${getNextCronRunLabel(timezone)} (07:00 UTC cron)`;

  return (
    <div className="max-w-2xl mx-auto rounded-2xl bg-slate-900/75 border border-slate-800 p-4 sm:p-6 md:p-8 backdrop-blur-sm shadow-xl space-y-5">
      {/* Header */}
      <div className="text-center">
        <div className="flex items-center justify-center gap-2 flex-wrap mb-2">
          <h2 className="text-xl sm:text-2xl font-serif text-white font-medium">
            Automated Daily Job Digest
          </h2>
          {savedSetting && (
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                isVerified
                  ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                  : "bg-amber-500/15 border-amber-500/35 text-amber-200"
              }`}
            >
              {isVerified ? "✓ Verified" : "Pending verification"}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
          Scheduled via GitHub Actions once daily at <strong className="text-white">07:00 UTC</strong> ({localDeliveryLabel} in your timezone). Fresh postings are scored, deduplicated, and emailed directly to your inbox.
        </p>
      </div>

      {/* Status Line */}
      <div className="rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs text-slate-300">
        <div>
          <span className="text-slate-400 font-medium">Last sent: </span>
          <span className="text-white font-medium">{lastSentLabel}</span>
        </div>
        <div>
          <span className="text-slate-400 font-medium">Next digest: </span>
          <span className="text-amber-300 font-medium">{nextDigestLabel}</span>
        </div>
      </div>

      {/* Resume Dependency Banner */}
      {hasResume ? (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2 flex-wrap">
          <span>
            ✓ Using resume: <strong className="text-white">{resumeFileName || "Cloud Resume"}</strong> ({resumeSkills?.length || 0} skills)
          </span>
        </div>
      ) : (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3.5 text-xs text-amber-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span>⚠️ Upload a resume in Job Matcher so we can score matches.</span>
            {onGoToMatcher && (
              <button
                type="button"
                onClick={onGoToMatcher}
                className="text-xs font-bold text-amber-300 hover:text-amber-200 underline"
              >
                Go to Job Matcher →
              </button>
            )}
          </div>
          <label htmlFor="digest-keyword-only" className="flex items-center gap-2 cursor-pointer text-slate-200">
            <input
              id="digest-keyword-only"
              type="checkbox"
              checked={keywordOnly}
              onChange={(e) => {
                setKeywordOnly(e.target.checked);
                setFieldErrors((p) => ({ ...p, resume: undefined }));
                markEdited();
              }}
              className="rounded border-slate-700 text-amber-500 focus:ring-amber-500 bg-slate-950"
            />
            <span>Use keyword-only mode (score jobs by role keywords without a resume)</span>
          </label>
          {fieldErrors.resume && (
            <p role="alert" className="text-[11px] text-rose-300">
              {fieldErrors.resume}
            </p>
          )}
        </div>
      )}

      {/* Save Success / Error Banners (aria-live) */}
      <div aria-live="polite" className="space-y-2">
        {saveSuccess && (
          <div className="p-3.5 rounded-xl text-xs border bg-emerald-950/50 border-emerald-500/40 text-emerald-200 flex items-center justify-between gap-2 flex-wrap">
            <span>✓ {saveSuccess}</span>
            {savedSetting && !isVerified && (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={resendingVerify}
                className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline"
              >
                {resendingVerify ? "Sending…" : "Resend verification"}
              </button>
            )}
          </div>
        )}

        {saveError && (
          <div role="alert" className="p-3.5 rounded-xl text-xs border bg-rose-500/10 border-rose-500/40 text-rose-200 flex items-center justify-between gap-3">
            <span>⚠️ {saveError}</span>
            <button
              type="button"
              onClick={() => handleSave()}
              className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white text-xs font-semibold flex-shrink-0"
            >
              ↺ Retry
            </button>
          </div>
        )}

        {testFeedback && (
          <div
            role={testFeedback.type === "error" ? "alert" : "status"}
            className={`p-3 rounded-xl text-xs border ${
              testFeedback.type === "error"
                ? "bg-rose-500/10 border-rose-500/35 text-rose-200"
                : "bg-emerald-500/10 border-emerald-500/35 text-emerald-200"
            }`}
          >
            {testFeedback.message}
          </div>
        )}
      </div>

      <form onSubmit={handleSave} noValidate className="flex flex-col gap-4">
        {/* Email */}
        <div>
          <label htmlFor="digest-email" className="block text-xs font-medium text-slate-200 mb-1.5">
            Recipient Email Address <span className="text-amber-400" aria-hidden="true">*</span>
          </label>
          <input
            id="digest-email"
            type="email"
            required
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "digest-email-err digest-email-privacy" : "digest-email-privacy"}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFieldErrors((p) => ({ ...p, email: undefined }));
              markEdited();
            }}
            placeholder="your-email@gmail.com"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-400 transition"
          />
          {fieldErrors.email && (
            <p id="digest-email-err" role="alert" className="text-[11px] text-rose-300 mt-1">
              {fieldErrors.email}
            </p>
          )}
          <p id="digest-email-privacy" className="text-[11px] text-slate-300 mt-1.5">
            We use your email only to send job digests. You can unsubscribe or delete your data any time.
          </p>
        </div>

        {/* Role Chips & Location (stacks under 640px) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="digest-role-input" className="block text-xs font-medium text-slate-200 mb-1.5">
              Target Roles / Keywords <span className="text-amber-400" aria-hidden="true">*</span>{" "}
              <span className="text-slate-300 font-normal">({roles.length}/5)</span>
            </label>
            <div className="flex gap-1.5">
              <input
                id="digest-role-input"
                type="text"
                aria-invalid={Boolean(fieldErrors.roles)}
                aria-describedby={fieldErrors.roles ? "digest-roles-err" : undefined}
                value={roleInput}
                onChange={(e) => {
                  setRoleInput(e.target.value);
                  setFieldErrors((p) => ({ ...p, roles: undefined }));
                  markEdited();
                }}
                onKeyDown={handleRoleKeyDown}
                placeholder="Type role & press Enter"
                className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-400 transition"
              />
              <button
                type="button"
                onClick={() => addRole(roleInput)}
                disabled={!roleInput.trim() || roles.length >= 5}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-white border border-slate-700 transition"
              >
                Add
              </button>
            </div>
            {roles.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {roles.map((r) => (
                  <span
                    key={r}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-200 text-[11px] font-medium"
                  >
                    <span>{r}</span>
                    <button
                      type="button"
                      onClick={() => removeRole(r)}
                      aria-label={`Remove ${r}`}
                      className="text-amber-200 hover:text-white leading-none"
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-1 mt-2">
              {COMMON_JOB_ROLES.filter(
                (sug) => !roles.some((r) => r.toLowerCase() === sug.toLowerCase())
              )
                .slice(0, 4)
                .map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => addRole(sug)}
                    disabled={roles.length >= 5}
                    className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 disabled:opacity-40 transition"
                  >
                    + {sug}
                  </button>
                ))}
            </div>
            {fieldErrors.roles && (
              <p id="digest-roles-err" role="alert" className="text-[11px] text-rose-300 mt-1">
                {fieldErrors.roles}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="digest-location" className="block text-xs font-medium text-slate-200 mb-1.5">
              Preferred Location (Optional)
            </label>
            <input
              id="digest-location"
              type="text"
              list="digest-location-options"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                markEdited();
              }}
              placeholder="e.g. Remote, Kolkata, London"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-400 transition"
            />
            <datalist id="digest-location-options">
              {COMMON_LOCATIONS.map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {["Remote", "Hybrid"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setLocation(preset);
                    markEdited();
                  }}
                  className={`text-[10px] px-2.5 py-0.5 rounded-md border transition ${
                    location.trim().toLowerCase() === preset.toLowerCase()
                      ? "bg-amber-500/20 border-amber-500/40 text-amber-200 font-semibold"
                      : "bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Delivery Time & Timezone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="digest-delivery-time" className="block text-xs font-medium text-slate-200 mb-1.5">
              Delivery Time
            </label>
            <select
              id="digest-delivery-time"
              value={deliveryTimeUtc}
              onChange={(e) => {
                setDeliveryTimeUtc(e.target.value);
                markEdited();
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white transition"
            >
              <option value="07:00">Daily at {localDeliveryLabel} (07:00 UTC cron)</option>
            </select>
            <p className="text-[11px] text-slate-300 mt-1">
              GitHub Actions triggers once daily at 07:00 UTC.
            </p>
          </div>

          <div>
            <label htmlFor="digest-timezone" className="block text-xs font-medium text-slate-200 mb-1.5">
              Your Timezone
            </label>
            <select
              id="digest-timezone"
              value={timezone}
              onChange={(e) => {
                setTimezone(e.target.value);
                markEdited();
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white transition"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-300 mt-1">
              Detected: {detectedTz}
            </p>
          </div>
        </div>

        {/* Minimum Match Score */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="digest-min-score" className="text-xs font-medium text-slate-200">
              Minimum Match Score
            </label>
            <span className="text-xs font-mono font-bold text-amber-300">{minScore}%</span>
          </div>
          <input
            id="digest-min-score"
            type="range"
            min="0"
            max="100"
            step="5"
            value={minScore}
            onChange={(e) => {
              setMinScore(Number(e.target.value));
              markEdited();
            }}
            aria-valuetext={`${minScore}%`}
            className="w-full accent-amber-500 cursor-pointer"
          />
          <span className="text-[11px] text-slate-300 mt-1 block">
            Only jobs meeting or exceeding this match threshold will be included (default {DEFAULT_MIN_MATCH_SCORE}%).
          </span>
        </div>

        {/* Pause / Enable Digest Toggle */}
        <label htmlFor="digest-active" className="flex items-center gap-2.5 cursor-pointer pt-1">
          <input
            id="digest-active"
            type="checkbox"
            checked={active}
            onChange={(e) => {
              setActive(e.target.checked);
              markEdited();
            }}
            className="rounded border-slate-700 text-amber-500 focus:ring-amber-500 bg-slate-950"
          />
          <span className="text-xs text-slate-200 font-medium">
            Enable active daily digest emails (uncheck to pause)
          </span>
        </label>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            type="submit"
            disabled={!canSave}
            className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition shadow-lg shadow-amber-500/10 flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <span className="animate-spin text-sm" aria-hidden="true">⟳</span>
                <span>Saving Preferences…</span>
              </>
            ) : (
              <span>Save Digest Preferences</span>
            )}
          </button>

          <span
            title={
              !savedSetting
                ? "Save your digest preferences first"
                : !isVerified
                  ? "Confirm your email verification link before sending a test email"
                  : testCooldown > 0
                    ? `Wait ${testCooldown}s before sending another test email`
                    : "Send one sample digest email now"
            }
          >
            <button
              type="button"
              onClick={handleSendTestEmail}
              disabled={!savedSetting || !isVerified || sendingTest || testCooldown > 0}
              className="w-full sm:w-auto py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-200 border border-slate-700 text-xs font-semibold transition whitespace-nowrap"
            >
              {sendingTest
                ? "Sending test…"
                : testCooldown > 0
                  ? `Send test email (${testCooldown}s)`
                  : "✉️ Send test email"}
            </button>
          </span>
        </div>
      </form>

      {/* Delete My Data */}
      {savedSetting && (
        <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span className="text-[11px] text-slate-300">
            Remove your email address, preferences, and digest history.
          </span>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="text-xs font-semibold text-rose-300 hover:text-rose-200 underline self-start sm:self-auto"
            >
              Delete my data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteData}
                className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {deleting ? "Deleting…" : "Confirm Delete"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
