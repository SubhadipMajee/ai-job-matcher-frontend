import { useState, useEffect, useRef, lazy, Suspense } from "react";
import axios from "axios";
import { supabase } from "./supabase";
import AuthModal from "./components/AuthModal";
import DiffViewer from "./components/DiffViewer";
import InterviewPrepView from "./components/InterviewPrepView";
import NotFoundView from "./components/NotFoundView";
import CookieNotice from "./components/CookieNotice";
import { countActiveApplications, createApplication as saveTrackerApplication, listApplications as listTrackerApplications } from "./utils/trackerStorage";
import { DEFAULT_MIN_MATCH_SCORE } from "./utils/constants";
import { setUnauthorizedHandler, notifyUnauthorized } from "./utils/apiClient";

const KanbanTracker = lazy(() => import("./components/KanbanTracker"));
const DigestSettings = lazy(() => import("./components/DigestSettings"));
const ApplyPackModal = lazy(() => import("./components/ApplyPackModal"));
const LegalModal = lazy(() => import("./components/LegalModal"));
const FeedbackModal = lazy(() => import("./components/FeedbackModal"));
const ReportJobModal = lazy(() => import("./components/ReportJobModal"));
const ForgotPasswordView = lazy(() => import("./components/ForgotPasswordView"));
const ResetPasswordView = lazy(() => import("./components/ResetPasswordView"));

const isLocal = typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

let envApi = import.meta.env.VITE_API_URL;
if (envApi && envApi.includes("0oc7")) {
  envApi = null;
}

const API = envApi || (isLocal ? "/api" : "https://ai-job-matcher-api.onrender.com");
const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const MATCH_TIMEOUT_MS = 60000;

function formatFileSize(bytes) {
  if (typeof bytes !== "number" || isNaN(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatMatchError(err) {
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;
  const isAborted = err?.name === "CanceledError" || err?.code === "ERR_CANCELED" || err?.code === "ECONNABORTED";

  if (isAborted) {
    return {
      title: "Request timed out",
      message: "The backend took longer than 60 seconds to respond. It may still be waking up on a cold start — please retry.",
      isScannedPdf: false,
    };
  }
  if (!err?.response || err?.message === "Network Error") {
    return {
      title: "Unable to reach the server",
      message: "Check your internet connection or verify that the backend service is online, then try again.",
      isScannedPdf: false,
    };
  }
  if (status === 429) {
    return {
      title: "Rate limit reached",
      message: "Too many requests were sent in a short time. Wait a few seconds and click Retry.",
      isScannedPdf: false,
    };
  }
  if (status === 422 && typeof detail === "string" && detail.toLowerCase().includes("scanned pdf")) {
    return {
      title: "Unreadable PDF",
      message: detail,
      isScannedPdf: true,
    };
  }
  if (status >= 500) {
    return {
      title: "Server error",
      message: detail || "The backend encountered an internal error while matching jobs. Please retry in a moment.",
      isScannedPdf: false,
    };
  }
  return {
    title: "Could not load job matches",
    message: detail || err?.message || "An unexpected error occurred while matching your resume.",
    isScannedPdf: false,
  };
}

const DEMO_RESUME = {
  fileName: "Demo_Resume_Alex_Rivera.pdf",
  fileSize: 145200,
  targetRole: "Full Stack Developer",
  resumeText: `Alex Rivera — Senior Full Stack Developer
San Francisco, CA (Remote) | alex.rivera@example.com
Skills: React, TypeScript, JavaScript, Node.js, Python, FastAPI, PostgreSQL, Docker, AWS, Tailwind CSS, REST APIs, Git
Experience:
- Senior Software Engineer at CloudScale (2022–Present): Built React + TypeScript dashboards and FastAPI microservices serving 250k+ monthly users; containerized services with Docker and AWS ECS.
- Full Stack Developer at FinFlow (2020–2022): Developed Node.js and PostgreSQL billing pipelines and automated CI/CD workflows.`,
  resumeSkills: ["React", "TypeScript", "JavaScript", "Node.js", "Python", "FastAPI", "PostgreSQL", "Docker", "AWS", "Tailwind CSS", "REST APIs", "Git"],
  jobs: [
    {
      title: "Senior Full Stack Engineer",
      company: "Nimbus Labs",
      location: "Remote",
      job_type: "FULLTIME",
      experience: "4+ yrs",
      salary: "$145,000 - $175,000 / yr",
      date_posted: "2 days ago",
      link: "https://example.com/jobs/nimbus-senior-fullstack",
      score: 88,
      matched_skills: ["React", "TypeScript", "Python", "FastAPI", "PostgreSQL", "Docker", "AWS"],
      missing_skills: ["GraphQL"],
      description: "Lead end-to-end feature delivery across our React/TypeScript web platform and Python FastAPI backend services deployed on AWS.",
      qualifications: [
        "4+ years building production React and TypeScript applications",
        "Strong backend experience with Python/FastAPI and PostgreSQL",
        "Hands-on experience with Docker and AWS infrastructure",
      ],
    },
    {
      title: "Full Stack Product Engineer",
      company: "Veloce AI",
      location: "San Francisco, CA (Hybrid)",
      job_type: "FULLTIME",
      experience: "3-5 yrs",
      salary: "$135,000 - $165,000 / yr",
      date_posted: "4 days ago",
      link: "https://example.com/jobs/veloce-fullstack",
      score: 75,
      matched_skills: ["React", "TypeScript", "Node.js", "PostgreSQL", "Tailwind CSS", "REST APIs"],
      missing_skills: ["Next.js", "Redis"],
      description: "Build fast, AI-assisted developer workflows using React, TypeScript, Tailwind CSS, Node.js, and PostgreSQL.",
      qualifications: [
        "Proficiency in React, TypeScript, and modern CSS frameworks",
        "Experience designing REST APIs with Node.js and PostgreSQL",
      ],
    },
    {
      title: "Platform Software Engineer (Python / React)",
      company: "Orbit Systems",
      location: "Remote",
      job_type: "FULLTIME",
      experience: "3+ yrs",
      salary: "$130,000 - $155,000 / yr",
      date_posted: "1 week ago",
      link: "https://example.com/jobs/orbit-platform",
      score: 64,
      matched_skills: ["Python", "FastAPI", "React", "Docker", "Git"],
      missing_skills: ["Kubernetes", "Terraform", "Kafka"],
      description: "Scale internal developer tooling and deployment automation using Python, FastAPI, React, Docker, and Kubernetes.",
      qualifications: [
        "Solid Python backend engineering and React frontend skills",
        "Containerization with Docker; Kubernetes or Terraform is a plus",
      ],
    },
    {
      title: "Cloud Infrastructure Engineer",
      company: "DataForge",
      location: "New York, NY",
      job_type: "FULLTIME",
      experience: "5+ yrs",
      salary: "$150,000 - $180,000 / yr",
      date_posted: "1 week ago",
      link: "https://example.com/jobs/dataforge-infra",
      score: 45,
      matched_skills: ["AWS", "Docker", "Python"],
      missing_skills: ["Kubernetes", "Terraform", "Go", "Prometheus"],
      description: "Manage multi-region Kubernetes clusters, Terraform modules, and observability pipelines on AWS.",
      qualifications: [
        "Deep experience with Terraform, Kubernetes, and AWS networking",
        "Scripting and automation in Python or Go",
      ],
    },
  ],
};

async function apiReq(method, path, data = null, customHeaders = {}, retries = 4, responseType = "json", options = {}) {
  const headers = { ...customHeaders };
  const { signal, timeout = 120000 } = options;

  if (!headers.Authorization) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) {
      notifyUnauthorized("Please sign in to access this feature.");
      const err = new Error("Authentication required");
      err.response = { status: 401, data: { detail: "Authentication required" } };
      throw err;
    }
    headers.Authorization = `Bearer ${session.access_token}`;
  }

  const targetUrls = isLocal ? ["/api", "http://127.0.0.1:8000", "https://ai-job-matcher-api.onrender.com"] : [API];

  let lastError;
  for (const baseUrl of targetUrls) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      if (signal?.aborted) {
        const abortErr = new Error("Request canceled");
        abortErr.name = "CanceledError";
        abortErr.code = "ERR_CANCELED";
        throw abortErr;
      }
      try {
        return await axios({
          method,
          url: `${baseUrl}${path}`,
          data,
          headers,
          timeout,
          responseType,
          signal,
        });
      } catch (err) {
        lastError = err;
        if (signal?.aborted || err.name === "CanceledError" || err.code === "ERR_CANCELED") {
          throw err;
        }
        const status = err.response?.status;
        if (status === 401) {
          notifyUnauthorized("Your session has expired. Please sign in again.");
          throw err;
        }
        const isGatewayError = status === 502 || status === 503 || status === 504;
        if (err.response && !isGatewayError) {
          throw err;
        }
        const isNetworkError = (!err.response || isGatewayError) && (err.code === "ECONNABORTED" || err.message === "Network Error" || isGatewayError);
        if (isNetworkError && attempt < retries) {
          await new Promise((resolve, reject) => {
            const delayTimer = setTimeout(() => {
              signal?.removeEventListener("abort", onAbort);
              resolve();
            }, isLocal ? 1000 : 5000 * attempt);
            const onAbort = () => {
              clearTimeout(delayTimer);
              const abortErr = new Error("Request canceled");
              abortErr.name = "CanceledError";
              abortErr.code = "ERR_CANCELED";
              reject(abortErr);
            };
            if (signal) {
              signal.addEventListener("abort", onAbort, { once: true });
            }
          });
          continue;
        }
        break;
      }
    }
  }
  throw lastError;
}

const apiPost = (path, data, customHeaders = {}, method = "POST", options = {}) =>
  apiReq(method, path, data, customHeaders, 4, "json", options);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderFormattedResume(text) {
  if (!text) return "";
  const lines = text.split("\n");
  let html = "";
  let inList = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("## ")) {
      if (inList) { html += "</ul>"; inList = false; }
      html += `<h2 class="text-xl font-bold text-amber-400 mt-4 mb-1">${escapeHtml(line.slice(3).trim())}</h2>`;
      if (i + 1 < lines.length && !lines[i + 1].startsWith("#") && !lines[i + 1].startsWith("-") && lines[i + 1].trim()) {
        i++;
        html += `<div class="text-xs text-slate-400 mb-4">${escapeHtml(lines[i].trim())}</div>`;
      }
      continue;
    }
    if (line.startsWith("### ")) {
      if (inList) { html += "</ul>"; inList = false; }
      html += `<h3 class="text-sm font-semibold text-white uppercase tracking-wider mt-4 mb-2 border-b border-slate-800 pb-1">${escapeHtml(line.slice(4).trim())}</h3>`;
      continue;
    }
    if (line.match(/^\s*[-•*]\s/)) {
      if (!inList) { html += "<ul class='list-disc pl-5 space-y-1 text-xs text-slate-300 my-2'>"; inList = true; }
      let content = escapeHtml(line.replace(/^\s*[-•*]\s+/, ""));
      content = content.replace(/\*\*(.+?)\*\*/g, "<strong class='text-white font-medium'>$1</strong>");
      content = content.replace(/\*(.+?)\*/g, "<em>$1</em>");
      html += `<li>${content}</li>`;
      continue;
    }
    if (inList) { html += "</ul>"; inList = false; }
    if (!line.trim()) continue;
    let processed = escapeHtml(line)
      .replace(/\*\*(.+?)\*\*/g, "<strong class='text-white font-medium'>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>");
    html += `<p class="text-xs text-slate-300 my-1">${processed}</p>`;
  }
  if (inList) html += "</ul>";
  return html;
}

export default function App() {
  const [activeTab, setActiveTab] = useState("find");

  // User Auth State
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Job Search State
  const [file, setFile] = useState(null);
  const [jobRole, setJobRole] = useState("full stack developer");
  const [location, setLocation] = useState("");
  const [jobType, setJobType] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [minScore, setMinScore] = useState(DEFAULT_MIN_MATCH_SCORE);
  const [loading, setLoading] = useState(false);
  const [resumeText, setResumeText] = useState("");
  const [resumeSkills, setResumeSkills] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [results, setResults] = useState({});
  const [expanded, setExpanded] = useState({});
  const [busy, setBusy] = useState({});
  const [actionErrors, setActionErrors] = useState({});
  const [cardTab, setCardTab] = useState({});

  // Tailor & Diff State
  const [tailorFile, setTailorFile] = useState(null);
  const [tailorJD, setTailorJD] = useState("");
  const [tailorResumeText, setTailorResumeText] = useState("");
  const [tailorLoading, setTailorLoading] = useState(false);
  const [tailorResult, setTailorResult] = useState("");
  const [diffData, setDiffData] = useState(null);
  const [exportingFormat, setExportingFormat] = useState(null);
  const [tailorExportError, setTailorExportError] = useState("");

  // Modals, Legal & Pagination
  const [activeApplyPack, setActiveApplyPack] = useState(null);
  const [legalDoc, setLegalDoc] = useState(() => {
    const p = typeof window !== "undefined" ? window.location.pathname.toLowerCase() : "/";
    if (p === "/privacy") return "privacy";
    if (p === "/terms") return "terms";
    return null;
  });
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [reportingJob, setReportingJob] = useState(null);
  const [jobPage, setJobPage] = useState(1);
  const [loadingMoreJobs, setLoadingMoreJobs] = useState(false);
  const [hasMoreJobs, setHasMoreJobs] = useState(false);
  const [routePath, setRoutePath] = useState(() =>
    typeof window !== "undefined" ? window.location.pathname : "/"
  );
  const [passwordRecoveryReady, setPasswordRecoveryReady] = useState(false);

  const navigateTo = (path) => {
    if (typeof window !== "undefined" && window.location.pathname !== path) {
      window.history.pushState(null, "", path);
    }
    setRoutePath(path);
  };
  const [serverStatus, setServerStatus] = useState("");
  const [activePipelineCount, setActivePipelineCount] = useState(0);
  const [backendHealth, setBackendHealth] = useState("checking");
  const [resumeError, setResumeError] = useState("");
  const [resumeMeta, setResumeMeta] = useState(null);
  const [slowRequest, setSlowRequest] = useState(false);
  const [matchError, setMatchError] = useState(null);
  const fileInputRef = useRef(null);
  const analyzeAbortRef = useRef(null);
  const resumeTextRef = useRef("");
  resumeTextRef.current = resumeText;

  const setB = (k, v) => setBusy(p => ({ ...p, [k]: v }));
  const upd = (i, data) => setResults(p => ({ ...p, [i]: { ...p[i], ...data } }));
  const setErr = (k, msg) => setActionErrors(p => ({ ...p, [k]: msg }));
  const clearErr = (k) => setActionErrors(p => { const next = { ...p }; delete next[k]; return next; });

  const clearWorkspaceState = () => {
    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
      analyzeAbortRef.current = null;
    }
    setActiveTab("find");
    setFile(null);
    setResumeMeta(null);
    setResumeError("");
    setMatchError(null);
    setSlowRequest(false);
    setResumeText("");
    setResumeSkills([]);
    setJobs([]);
    setResults({});
    setExpanded({});
    setBusy({});
    setActionErrors({});
    setCardTab({});
    setTailorFile(null);
    setTailorJD("");
    setTailorResumeText("");
    setTailorResult("");
    setDiffData(null);
    setExportingFormat(null);
    setTailorExportError("");
    setActiveApplyPack(null);
    setServerStatus("");
    setActivePipelineCount(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signOut network errors and clear local session state anyway
    }
    setSession(null);
    setUser(null);
    setAuthError(null);
    clearWorkspaceState();
  };

  const handleDeleteAccount = async () => {
    await apiReq("DELETE", "/account");
    setLegalDoc(null);
    await handleLogout();
  };

  // Load Auth Session & Register Unauthorized Handler
  useEffect(() => {
    setUnauthorizedHandler(async (msg) => {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore signOut errors on forced logout
      }
      setSession(null);
      setUser(null);
      setAuthError(msg || "Your session has expired. Please sign in again.");
      clearWorkspaceState();
    });

    const handlePopState = () => {
      setRoutePath(window.location.pathname);
    };
    window.addEventListener("popstate", handlePopState);

    if (
      window.location.pathname.toLowerCase() !== "/reset-password" &&
      window.location.hash.includes("otp_expired")
    ) {
      window.history.replaceState(null, "", window.location.pathname);
      setAuthError("Your confirmation link has expired. Please sign in or request a new one.");
      setShowAuthModal(true);
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      setAuthLoading(false);
    }).catch(() => {
      setSession(null);
      setUser(null);
      setAuthLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setPasswordRecoveryReady(true);
      }
      setSession(session);
      setUser(session?.user ?? null);
      setAuthLoading(false);
      if (session) {
        setAuthError(null);
        setShowAuthModal(false);
      } else if (event === "SIGNED_OUT") {
        clearWorkspaceState();
      }
    });

    return () => {
      window.removeEventListener("popstate", handlePopState);
      setUnauthorizedHandler(null);
      subscription.unsubscribe();
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
      }
    };
  }, []);

  // Backend health check on load
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function checkHealth() {
      const targetUrls = isLocal ? ["/api", "http://127.0.0.1:8000", "https://ai-job-matcher-api.onrender.com"] : [API];
      for (const baseUrl of targetUrls) {
        if (cancelled) return;
        try {
          const res = await axios.get(`${baseUrl}/health`, {
            timeout: 30000,
            signal: controller.signal,
          });
          if (!cancelled && res?.status === 200 && res?.data?.status === "ok") {
            setBackendHealth("online");
            return;
          }
        } catch (err) {
          if (cancelled || err?.name === "CanceledError" || err?.code === "ERR_CANCELED") {
            return;
          }
        }
      }
      if (!cancelled) {
        setBackendHealth("offline");
      }
    }

    checkHealth();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  // Fetch Saved Resume & Active Pipeline Count if Logged In
  useEffect(() => {
    if (session?.access_token) {
      if (!resumeTextRef.current) {
        apiReq("GET", "/resume", null, {
          Authorization: `Bearer ${session.access_token}`
        }).then(res => {
          if (res?.data?.resume_text) {
            setResumeText(res.data.resume_text);
            setResumeSkills(res.data.resume_skills || []);
          }
        }).catch(() => {});
      }

      // Sync user's active Kanban pipeline count (Saved + Applied + Interviewing)
      listTrackerApplications({
        token: session.access_token,
        apiPost,
      }).then(({ items }) => {
        setActivePipelineCount(countActiveApplications(items));
      }).catch(() => {});
    } else {
      setActivePipelineCount(0);
    }
  }, [session]);

  const saveResumeToCloud = async () => {
    if (!session?.access_token) {
      setShowAuthModal(true);
      return;
    }
    if (!resumeText) return alert("Upload and parse a resume first.");

    try {
      const fd = new FormData();
      fd.append("resume_text", resumeText);
      fd.append("resume_skills", JSON.stringify(resumeSkills));
      await apiPost("/resume/save", fd, {
        Authorization: `Bearer ${session.access_token}`
      });
      alert("✓ Resume successfully synced to your cloud account!");
    } catch (e) {
      alert("Failed to sync resume: " + e.message);
    }
  };

  const validateAndSetResumeFile = (selected) => {
    if (!selected) return;
    const isPdf = selected.type === "application/pdf" || selected.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setResumeError("Only PDF files are accepted. Please upload a .pdf resume.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    if (selected.size > MAX_RESUME_BYTES) {
      setResumeError(`File is ${formatFileSize(selected.size)}, which exceeds the 5 MB limit.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setResumeError("");
    setMatchError(null);
    setFile(selected);
    setResumeMeta({ name: selected.name, size: selected.size, isDemo: false });
    setResumeText("");
    setResumeSkills([]);
  };

  const handleResumeUpload = (e) => {
    validateAndSetResumeFile(e.target.files?.[0]);
  };

  const handleResumeDrop = (e) => {
    e.preventDefault();
    validateAndSetResumeFile(e.dataTransfer?.files?.[0]);
  };

  const handleRemoveResume = () => {
    setFile(null);
    setResumeMeta(null);
    setResumeText("");
    setResumeSkills([]);
    setResumeError("");
    setMatchError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const loadDemoResume = () => {
    setFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setResumeMeta({ name: DEMO_RESUME.fileName, size: DEMO_RESUME.fileSize, isDemo: true });
    setResumeText(DEMO_RESUME.resumeText);
    setResumeSkills(DEMO_RESUME.resumeSkills);
    setJobRole(prev => (prev.trim() ? prev : DEMO_RESUME.targetRole));
    setResumeError("");
    setMatchError(null);
    setJobs(DEMO_RESUME.jobs);
    const demoResults = {};
    DEMO_RESUME.jobs.forEach((j, idx) => {
      demoResults[idx] = {
        score: j.score,
        matched_skills: j.matched_skills,
        missing: j.missing_skills,
        missing_skills: j.missing_skills,
      };
    });
    setResults(demoResults);
    setExpanded({});
  };

  const analyze = async () => {
    if (!file && !resumeText) {
      setResumeError("Please upload a resume PDF (or load the demo resume) first.");
      return;
    }
    if (!jobRole.trim()) return;

    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
    }
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, MATCH_TIMEOUT_MS);

    const slowTimerId = setTimeout(() => {
      setSlowRequest(true);
    }, 8000);

    setLoading(true);
    setSlowRequest(false);
    setMatchError(null);
    setResumeError("");
    setJobs([]);
    setResults({});
    setServerStatus("");

    try {
      let rText = resumeText;
      let rSkills = resumeSkills;

      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        const pr = await apiPost("/parse-resume", fd, {}, "POST", {
          signal: controller.signal,
          timeout: MATCH_TIMEOUT_MS,
        });
        rText = pr.data?.resume_text || "";
        if (!rText.trim()) {
          const scannedErr = new Error("This looks like a scanned PDF. Please upload a text-based PDF.");
          scannedErr.response = {
            status: 422,
            data: { detail: "This looks like a scanned PDF. Please upload a text-based PDF." },
          };
          throw scannedErr;
        }
        rSkills = pr.data.resume_skills || [];
        setResumeText(rText);
        setResumeSkills(rSkills);
      }

      const jf = new FormData();
      jf.append("job_role", jobRole.trim());
      jf.append("location", location);
      jf.append("job_type", jobType);
      jf.append("experience_level", experienceLevel);
      jf.append("resume_skills", JSON.stringify(rSkills || []));
      const jr = await apiPost("/fetch-jobs", jf, {}, "POST", {
        signal: controller.signal,
        timeout: MATCH_TIMEOUT_MS,
      });
      const rawJobs = jr.data.jobs || [];
      setBackendHealth("online");

      // Sort results by score descending
      const sortedJobs = [...rawJobs].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      setJobs(sortedJobs);
      setJobPage(1);
      setHasMoreJobs(sortedJobs.length >= 5);

      // Immediately populate score and skill overlap for every job
      const initResults = {};
      sortedJobs.forEach((j, i) => {
        initResults[i] = {
          score: j.score,
          matched_skills: j.matched_skills || [],
          missing: j.missing_skills || [],
          missing_skills: j.missing_skills || [],
        };
      });
      setResults(initResults);
    } catch (e) {
      const formatted = formatMatchError(e);
      if (formatted.isScannedPdf) {
        setResumeError(formatted.message);
        setFile(null);
        setResumeMeta(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else {
        setMatchError(formatted);
        if (!e?.response || e?.response?.status >= 502) {
          setBackendHealth("offline");
        }
      }
    } finally {
      clearTimeout(timeoutId);
      clearTimeout(slowTimerId);
      setSlowRequest(false);
      setLoading(false);
      if (analyzeAbortRef.current === controller) {
        analyzeAbortRef.current = null;
      }
    }
  };

  const loadMoreJobs = async () => {
    if (loadingMoreJobs || !jobRole.trim()) return;
    const nextPage = jobPage + 1;
    setLoadingMoreJobs(true);
    try {
      const jf = new FormData();
      jf.append("job_role", jobRole.trim());
      jf.append("location", location);
      jf.append("job_type", jobType);
      jf.append("experience_level", experienceLevel);
      jf.append("resume_skills", JSON.stringify(resumeSkills || []));
      jf.append("page", String(nextPage));
      const jr = await apiPost("/fetch-jobs", jf);
      const nextJobs = jr.data?.jobs || [];
      if (nextJobs.length === 0) {
        setHasMoreJobs(false);
        return;
      }
      const existingIds = new Set(jobs.map(j => j.job_id || `${j.title}|${j.company}`.toLowerCase()));
      const uniqueNew = nextJobs.filter(j => {
        const key = j.job_id || `${j.title}|${j.company}`.toLowerCase();
        return !existingIds.has(key);
      });
      if (uniqueNew.length === 0) {
        setHasMoreJobs(false);
        return;
      }
      const startIndex = jobs.length;
      setJobs(prev => [...prev, ...uniqueNew]);
      setResults(prev => {
        const copy = { ...prev };
        uniqueNew.forEach((j, offset) => {
          copy[startIndex + offset] = {
            score: j.score,
            matched_skills: j.matched_skills || [],
            missing: j.missing_skills || [],
            missing_skills: j.missing_skills || [],
          };
        });
        return copy;
      });
      setJobPage(nextPage);
      setHasMoreJobs(nextJobs.length >= 5);
    } catch {
      setHasMoreJobs(false);
    } finally {
      setLoadingMoreJobs(false);
    }
  };

  const handleJobReported = (reportedJobId) => {
    setJobs(prev =>
      prev.filter(j => (j.job_id || `${j.title}|${j.company}`.toLowerCase().replace(/\s+/g, "-")) !== reportedJobId)
    );
  };

  const semanticMatch = async (job, i) => {
    setB(`sm${i}`, true);
    clearErr(`sm${i}`);
    try {
      const fd = new FormData();
      fd.append("resume_skills", JSON.stringify(resumeSkills));
      fd.append("job_description", job.description);
      fd.append("threshold", "50");
      const res = await apiPost("/semantic-match", fd);
      upd(i, { semantic: res.data });
      setExpanded(p => ({ ...p, [i]: true }));
    } catch (e) {
      setErr(`sm${i}`, e.response?.data?.detail || e.message);
    }
    setB(`sm${i}`, false);
  };

  const atsScore = async (job, i) => {
    setB(`ats${i}`, true);
    clearErr(`ats${i}`);
    try {
      const fd = new FormData();
      fd.append("resume_text", resumeText);
      fd.append("job_description", job.description);
      const res = await apiPost("/ats-score", fd);
      upd(i, { ats: res.data });
      setExpanded(p => ({ ...p, [i]: true }));
    } catch (e) {
      setErr(`ats${i}`, e.response?.data?.detail || e.message);
    }
    setB(`ats${i}`, false);
  };

  const skillRoadmap = async (job, i) => {
    const missing = results[i]?.missing || results[i]?.semantic?.missing_skills;
    if (!missing || missing.length === 0) {
      setErr(`rm${i}`, "No missing skills identified to build a roadmap.");
      return;
    }
    setB(`rm${i}`, true);
    clearErr(`rm${i}`);
    try {
      const fd = new FormData();
      fd.append("missing_skills", JSON.stringify(missing));
      const res = await apiPost("/skill-roadmap", fd);
      upd(i, { roadmap: res.data.roadmap });
      setExpanded(p => ({ ...p, [i]: true }));
    } catch (e) {
      setErr(`rm${i}`, e.response?.data?.detail || e.message);
    }
    setB(`rm${i}`, false);
  };

  const interviewPrep = async (job, i) => {
    setB(`ip${i}`, true);
    clearErr(`ip${i}`);
    try {
      const fd = new FormData();
      fd.append("resume_text", resumeText);
      fd.append("job_description", job.description);
      const res = await apiPost("/interview-prep", fd);
      upd(i, { interviewPrep: res.data });
      setExpanded(p => ({ ...p, [i]: true }));
    } catch (e) {
      setErr(`ip${i}`, e.response?.data?.detail || e.message);
    }
    setB(`ip${i}`, false);
  };

  const applyPack = async (job, i) => {
    setB(`ap${i}`, true);
    clearErr(`ap${i}`);
    try {
      const f = new FormData();
      f.append("resume_text", resumeText);
      f.append("job_title", job.title);
      f.append("company", job.company);
      f.append("job_description", job.description);
      f.append("link", job.link || "");
      const r = await apiPost("/apply-pack", f);
      setActiveApplyPack(r.data);
    } catch (e) {
      setErr(`ap${i}`, e.response?.data?.detail || e.message);
    }
    setB(`ap${i}`, false);
  };

  const trackJob = async (job, i) => {
    setB(`tr${i}`, true);
    clearErr(`tr${i}`);
    try {
      const score = results[i]?.semantic?.score ?? results[i]?.score ?? job.score;
      await saveTrackerApplication({
        token: session?.access_token,
        apiPost,
        payload: {
          title: job.title,
          company: job.company,
          link: job.link || "",
          location: job.location || "",
          salary: job.salary || "",
          matchScore: typeof score === "number" && !Number.isNaN(score) ? Math.round(score) : null,
          stage: "saved",
          jobDescription: job.description || "",
          applied_at: new Date().toISOString().slice(0, 10),
        },
      });
      upd(i, { tracked: true });
      const { items } = await listTrackerApplications({
        token: session?.access_token,
        apiPost,
      });
      setActivePipelineCount(countActiveApplications(items));
    } catch (e) {
      if (e.response?.status === 401) {
        setShowAuthModal(true);
      } else {
        setErr(`tr${i}`, "Failed to save to tracker: " + (e.response?.data?.detail || e.message));
      }
    }
    setB(`tr${i}`, false);
  };

  const tailorResume = async () => {
    if (!tailorFile && !resumeText) return alert("Upload your resume PDF");
    if (!tailorJD) return alert("Paste a job description");
    setTailorLoading(true);
    setTailorResult("");
    setDiffData(null);
    setTailorExportError("");
    setServerStatus("waking");
    try {
      let rText = tailorResumeText || resumeText;
      if (!rText && tailorFile) {
        const fd = new FormData(); fd.append("file", tailorFile);
        const pr = await apiPost("/parse-resume", fd);
        rText = pr.data.resume_text;
        setTailorResumeText(rText);
      }
      setServerStatus("");
      const td = new FormData();
      td.append("resume_text", rText);
      td.append("job_description", tailorJD);
      const tr = await apiPost("/tailor-resume", td);
      setTailorResult(tr.data.tailored_resume);
    } catch (e) {
      setServerStatus("error");
      alert("Tailoring error: " + (e.response?.data?.detail || e.message));
    }
    setTailorLoading(false);
  };

  const viewDiff = async () => {
    const orig = tailorResumeText || resumeText;
    if (!orig || !tailorResult) return alert("Generate a tailored resume first to compare.");
    try {
      const fd = new FormData();
      fd.append("original_text", orig);
      fd.append("tailored_text", tailorResult);
      const r = await apiPost("/diff-resume", fd);
      setDiffData(r.data);
    } catch (e) {
      alert("Diff error: " + e.message);
    }
  };

  const dlTxt = (text, name) => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportResume = async (text, format, company = "", jobTitle = "") => {
    if (!text?.trim()) {
      throw new Error("No resume content available to export.");
    }
    const fd = new FormData();
    fd.append("resume_text", text);
    fd.append("format", format);
    if (company) fd.append("company", company);
    if (jobTitle) fd.append("job_title", jobTitle);

    try {
      const res = await apiReq("POST", "/export-resume", fd, {}, 4, "blob");
      const disposition = res.headers?.["content-disposition"] || "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename = filenameMatch?.[1] || `Tailored_Resume.${format}`;
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      let detail = err.response?.data?.detail || err.message || "Export failed.";
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          if (parsed?.detail) detail = parsed.detail;
        } catch {
          // Keep fallback error message
        }
      }
      throw new Error(detail);
    }
  };

  const handleTailorExport = async (format) => {
    setExportingFormat(format);
    setTailorExportError("");
    try {
      await handleExportResume(tailorResult, format);
    } catch (e) {
      setTailorExportError(e.message);
    } finally {
      setExportingFormat(null);
    }
  };

  // User initials
  const userInitials = user?.email
    ? user.email.slice(0, 2).toUpperCase()
    : "SM";

  // Compute highest match score dynamically from results
  const validScores = Object.values(results)
    .map(r => r?.semantic?.score ?? r?.score)
    .filter(s => typeof s === "number" && !isNaN(s));
  const hasTopScore = validScores.length > 0;
  const highestScore = hasTopScore ? Math.max(...validScores) : null;

  // Resume & validation derived state
  const hasResume = Boolean(file || resumeText);
  const hasTargetRole = Boolean(jobRole.trim());
  const isFindDisabled = loading || !hasResume || !hasTargetRole;
  const findDisabledReason = !hasResume && !hasTargetRole
    ? "Upload a resume PDF and enter a target role to find matches."
    : !hasResume
      ? "Upload a resume PDF (or try the demo resume) to find matches."
      : !hasTargetRole
        ? "Enter a target job role to find matches."
        : "";
  const activeResumeName = file
    ? file.name
    : resumeMeta?.name
      ? resumeMeta.name
      : resumeText
        ? "Cloud Resume"
        : "No Resume";
  const activeResumeSize = file
    ? formatFileSize(file.size)
    : resumeMeta?.size
      ? formatFileSize(resumeMeta.size)
      : resumeText
        ? "Saved in cloud"
        : "";

  const normalizedRoute = routePath.toLowerCase();
  const knownRoutes = ["/", "/privacy", "/terms", "/forgot-password", "/reset-password"];
  if (!knownRoutes.includes(normalizedRoute)) {
    return (
      <NotFoundView
        onGoHome={() => navigateTo("/")}
      />
    );
  }

  if (normalizedRoute === "/forgot-password") {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#080C14]" />}>
        <ForgotPasswordView onBackToSignIn={() => navigateTo("/")} />
      </Suspense>
    );
  }

  if (normalizedRoute === "/reset-password") {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#080C14]" />}>
        <ResetPasswordView
          isRecoveryReady={passwordRecoveryReady}
          onGoToForgotPassword={() => navigateTo("/forgot-password")}
          onResetComplete={() => {
            setPasswordRecoveryReady(false);
            navigateTo("/");
          }}
        />
      </Suspense>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#080C14] flex flex-col items-center justify-center gap-3 text-slate-300">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 font-bold text-xl shadow-lg shadow-amber-500/20 animate-pulse">
          ✦
        </div>
        <div className="text-xs font-medium tracking-wider uppercase text-slate-400">
          Verifying workspace session…
        </div>
      </div>
    );
  }

  if (!session || !user) {
    return (
      <div className="min-h-screen bg-[#080C14] text-slate-200">
        <AuthModal
          isOpen={true}
          isRequired={true}
          initialError={authError}
          onOpenLegal={(doc) => setLegalDoc(doc)}
          onForgotPassword={() => navigateTo("/forgot-password")}
          onAuthSuccess={(s) => {
            setSession(s);
            setUser(s?.user ?? null);
            setAuthError(null);
            setShowAuthModal(false);
          }}
        />
        <Suspense fallback={null}>
          {legalDoc && (
            <LegalModal
              initialDoc={legalDoc}
              onClose={() => setLegalDoc(null)}
            />
          )}
        </Suspense>
        <CookieNotice onOpenPrivacy={() => setLegalDoc("privacy")} />
      </div>
    );
  }

  return (
    <div className="app-shell text-slate-200">

      {/* ════ TOP BAR ════ */}
      <header className="app-topbar sticky top-0 z-50 border-b border-brand-border bg-brand-panel/95 backdrop-blur-md flex items-center justify-between px-3 sm:px-4 lg:px-6" style={{height:"56px"}}>
        {/* Brand */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 font-bold text-sm sm:text-base shadow-lg shadow-amber-500/20 flex-shrink-0">
            ✦
          </div>
          <div className="hidden sm:flex flex-col leading-tight min-w-0">
            <span className="text-[10px] font-semibold tracking-widest text-amber-400 uppercase">AI Career Co-Pilot</span>
            <span className="text-sm font-semibold text-white tracking-tight truncate">Job Search OS</span>
          </div>
          <span className="sm:hidden text-xs sm:text-sm font-bold text-white truncate">Job Search OS</span>
          <div className="hidden lg:block h-5 w-px bg-brand-border mx-1" />
          <div
            title="Backend status"
            aria-label={`Backend status: ${backendHealth === "online" ? "Live" : backendHealth === "checking" ? "Checking" : "Offline"}`}
            className={`hidden sm:flex items-center gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full border text-[10px] sm:text-[11px] font-medium flex-shrink-0 ${
              backendHealth === "online"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : backendHealth === "checking"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            <span className="relative flex h-1.5 w-1.5">
              {backendHealth === "online" && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                backendHealth === "online" ? "bg-emerald-500" : backendHealth === "checking" ? "bg-amber-400" : "bg-rose-500"
              }`} />
            </span>
            <span>
              {backendHealth === "online"
                ? (jobs.length > 0 ? `${jobs.length} matches` : "Live")
                : backendHealth === "checking"
                  ? "Checking…"
                  : "Offline"}
            </span>
          </div>
        </div>

        {/* Right */}
        <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-3 flex-shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <div
              title="Active job applications currently tracked in your Kanban pipeline"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-surface border border-brand-border text-[11px] cursor-help"
            >
              <span className="text-slate-300">Pipeline</span>
              <span className="text-white font-bold">{activePipelineCount}</span>
              <span className="text-sky-300 font-medium">{user ? "in flight" : "demo"}</span>
            </div>
            <div
              title="Highest match score across your current job search results"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-surface border border-brand-border text-[11px] cursor-help"
            >
              <span className="text-slate-300">Top</span>
              <span className="text-emerald-300 font-bold">{hasTopScore ? `${highestScore}%` : "—"}</span>
            </div>
          </div>
          <div className="hidden md:block h-5 w-px bg-brand-border" />
          {user ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              {resumeText && (
                <button type="button" onClick={saveResumeToCloud} className="hidden sm:flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200 px-2 py-1 rounded-md hover:bg-amber-500/10 transition" title="Sync resume to your cloud account" aria-label="Sync resume to cloud">
                  ☁️ Sync
                </button>
              )}
              <div className="flex items-center gap-1.5 sm:gap-2 px-2 py-1 rounded-full bg-brand-surface border border-brand-border hover:border-slate-600 transition cursor-pointer max-w-[130px] sm:max-w-none">
                {user.user_metadata?.avatar_url ? (
                  <img src={user.user_metadata.avatar_url} alt="Profile" className="w-5 h-5 sm:w-6 sm:h-6 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-white flex-shrink-0">{userInitials}</div>
                )}
                <span className="hidden md:inline text-[11px] text-slate-200 font-medium max-w-[120px] truncate">{user.user_metadata?.full_name || user.email}</span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-brand-surface border border-transparent hover:border-brand-border transition whitespace-nowrap"
              >
                <svg aria-hidden="true" className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          ) : (
            <button onClick={() => setShowAuthModal(true)} className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition">
              Sign In →
            </button>
          )}
        </div>
      </header>

      {/* ════ SIDEBAR ════ */}
      <nav className="app-sidebar" aria-label="Main Navigation">
        {/* Resume chip */}
        <div className="mb-4 p-3 rounded-xl bg-brand-surface border border-brand-border">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 text-sm flex-shrink-0" aria-hidden="true">📄</div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-white truncate" title={activeResumeName}>{activeResumeName}</div>
              <div className="text-[10px] text-slate-300 truncate">
                {resumeSkills.length > 0
                  ? `${resumeSkills.length} skills parsed`
                  : activeResumeSize
                    ? `${activeResumeSize} · Ready`
                    : "Upload to start"}
              </div>
            </div>
          </div>
        </div>

        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-300 px-3 mb-1.5">Workspace</div>

        {[
          { id: "find",    icon: "🔍", label: "Job Matcher",    badge: jobs.length > 0 ? jobs.length : null },
          { id: "tailor",  icon: "✨", label: "Tailor & Diff",  badge: null },
          { id: "tracker", icon: "📌", label: "Kanban Tracker", badge: activePipelineCount },
          { id: "digest",  icon: "📬", label: "Daily Digest",   badge: null },
        ].map(({ id, icon, label, badge }) => (
          <button key={id} onClick={() => setActiveTab(id)} className={`nav-item w-full text-left ${activeTab === id ? "active" : ""}`}>
            <span className="nav-icon">{icon}</span>
            <span className="flex-1">{label}</span>
            {badge != null && badge > 0 && (
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${activeTab === id ? "bg-amber-500 text-slate-950" : "bg-brand-border text-slate-300"}`}>{badge}</span>
            )}
          </button>
        ))}

        <div className="flex-1" />
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-300 px-3 mb-1.5">Stats</div>
        <div className="p-3 rounded-xl bg-brand-surface border border-brand-border space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-300">Jobs Scored</span>
            <span className="text-white font-bold">{validScores.length}</span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-300">Top Match</span>
            <span className="text-emerald-300 font-bold" title="Highest match score from your current search results">{hasTopScore ? `${highestScore}%` : "—"}</span>
          </div>
          <div className="h-px bg-brand-border" />
          <span
            className="block"
            title={
              !hasResume
                ? "Upload a resume PDF first to run a Quick Scan"
                : !hasTargetRole
                  ? "Enter a Target Role to run a Quick Scan"
                  : "Run a quick job match scan using your current resume and target role"
            }
          >
            <button
              type="button"
              onClick={() => { setActiveTab("find"); analyze(); }}
              disabled={isFindDisabled}
              aria-label="Quick Scan: match live jobs against your uploaded resume"
              className="w-full text-xs font-semibold py-2 px-3 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 disabled:cursor-not-allowed text-white border border-amber-500/40 transition flex items-center justify-center gap-1.5"
            >
              {loading ? "Scanning…" : "⚡ Quick Scan"}
            </button>
          </span>
        </div>

        <div className="mt-3 pt-3 border-t border-brand-border/70 px-1 flex flex-col gap-1.5 text-[11px] text-slate-400">
          <button
            type="button"
            onClick={() => setShowFeedbackModal(true)}
            className="text-left px-2 py-1.5 rounded-lg hover:bg-brand-surface hover:text-amber-300 transition flex items-center gap-1.5"
          >
            <span aria-hidden="true">💬</span>
            <span>Feedback &amp; Support</span>
          </button>
          <div className="flex items-center gap-2 px-2 py-1 text-[10px]">
            <button type="button" onClick={() => setLegalDoc("privacy")} className="hover:text-amber-300 underline">
              Privacy &amp; Data
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => setLegalDoc("terms")} className="hover:text-amber-300 underline">
              Terms
            </button>
          </div>
        </div>
      </nav>

      {/* ════ MAIN CONTENT ════ */}
      <main className="app-content">
        <div className="px-3 sm:px-6 lg:px-8 xl:px-10 py-4 sm:py-6 flex flex-col gap-5 sm:gap-6 max-w-screen-2xl">

          {serverStatus === "waking" && (
            <div className="flex items-center gap-3 p-3 rounded-xl bg-amber-500/8 border border-amber-500/25 text-xs text-amber-300">
              <span className="animate-spin text-base">⏳</span>
              <span>Connecting to AI backend — server waking (~20s on free tier)…</span>
            </div>
          )}

          {/* ── TAB 1: JOB MATCHER ── */}
          {activeTab === "find" && (
            <div className="flex flex-col gap-4 sm:gap-5">
              <div className="flex items-center justify-between flex-wrap gap-2.5">
                <div>
                  <h1 className="text-lg sm:text-xl font-serif text-white font-medium tracking-tight">Job Matcher</h1>
                  <p className="text-xs text-slate-300 mt-0.5">Upload your resume — AI scores live openings against your skills in real time.</p>
                </div>
                {jobs.length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-slate-300 bg-brand-surface border border-brand-border px-3 py-1.5 rounded-full font-mono">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" aria-hidden="true" />{jobs.length} opportunities found
                  </div>
                )}
              </div>

              {/* ── Command bar form ── */}
              <div className="surface-card p-3.5 sm:p-5 shadow-xl">
                <div className="matcher-filter-grid">
                  {/* Resume PDF */}
                  <div className="matcher-filter-field">
                    <div className="matcher-filter-label-row">
                      <label htmlFor="resume-upload" className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider whitespace-nowrap">
                        Resume (PDF) <span className="text-amber-400" aria-hidden="true">*</span>
                      </label>
                    </div>
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={handleResumeDrop}
                      className={`matcher-filter-control relative border border-dashed rounded-xl px-3 flex items-center justify-between gap-2 transition bg-brand-panel ${
                        resumeError
                          ? "border-rose-500/70"
                          : hasResume
                            ? "border-amber-500/60"
                            : "border-brand-border hover:border-amber-500/60"
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        id="resume-upload"
                        type="file"
                        accept=".pdf,application/pdf"
                        onChange={handleResumeUpload}
                        className="sr-only"
                      />
                      {hasResume ? (
                        <>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            title={`${activeResumeName}${activeResumeSize ? ` (${activeResumeSize})` : ""} — Click to replace PDF`}
                            aria-label={`Selected resume ${activeResumeName}. Click to replace PDF`}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span className="text-base flex-shrink-0" aria-hidden="true">📄</span>
                            <span className="min-w-0 flex-1 leading-tight">
                              <span className="block text-xs font-semibold text-amber-300 truncate">{activeResumeName}</span>
                              {activeResumeSize && (
                                <span className="block text-[10px] text-slate-300 truncate">{activeResumeSize}</span>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveResume}
                            aria-label="Remove uploaded resume"
                            title="Remove resume"
                            className="flex-shrink-0 w-6 h-6 rounded-md flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-700/80 transition text-xs"
                          >
                            ✕
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full h-full flex items-center justify-center gap-2 text-xs text-slate-300 hover:text-white transition cursor-pointer"
                        >
                          <span className="text-base flex-shrink-0" aria-hidden="true">📄</span>
                          <span className="truncate font-medium">Upload / Drop PDF</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Target Role */}
                  <div className="matcher-filter-field">
                    <div className="matcher-filter-label-row">
                      <label htmlFor="target-role" className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider whitespace-nowrap">
                        Target Role <span className="text-amber-400" aria-hidden="true">*</span>
                      </label>
                    </div>
                    <input
                      id="target-role"
                      type="text"
                      required
                      placeholder="e.g. Full Stack Developer"
                      value={jobRole}
                      onChange={e => setJobRole(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && !isFindDisabled && analyze()}
                      className="matcher-filter-control w-full bg-brand-panel border border-brand-border rounded-xl px-3.5 text-xs sm:text-sm text-white placeholder-slate-400 transition"
                    />
                  </div>

                  {/* Experience */}
                  <div className="matcher-filter-field">
                    <div className="matcher-filter-label-row">
                      <label htmlFor="experience-level" className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider whitespace-nowrap">
                        Experience
                      </label>
                    </div>
                    <select
                      id="experience-level"
                      value={experienceLevel}
                      onChange={e => setExperienceLevel(e.target.value)}
                      className="matcher-filter-control w-full bg-brand-panel border border-brand-border rounded-xl px-3 text-xs text-white transition"
                    >
                      <option value="">Any Experience</option>
                      <option value="ENTRY_LEVEL">Entry Level (0-2 yrs)</option>
                      <option value="MID_LEVEL">Mid Level (3-5 yrs)</option>
                      <option value="SENIOR">Senior (5-8 yrs)</option>
                      <option value="LEAD">Lead / Staff (8+ yrs)</option>
                      <option value="EXECUTIVE">Executive / Dir</option>
                    </select>
                  </div>

                  {/* Location */}
                  <div className="matcher-filter-field">
                    <div className="matcher-filter-label-row">
                      <label htmlFor="job-location" className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider whitespace-nowrap">
                        Location
                      </label>
                    </div>
                    <input
                      id="job-location"
                      type="text"
                      placeholder="Remote, Bangalore…"
                      value={location}
                      onChange={e => setLocation(e.target.value)}
                      className="matcher-filter-control w-full bg-brand-panel border border-brand-border rounded-xl px-3.5 text-xs sm:text-sm text-white placeholder-slate-400 transition"
                    />
                  </div>

                  {/* Type */}
                  <div className="matcher-filter-field">
                    <div className="matcher-filter-label-row">
                      <label htmlFor="job-type" className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider whitespace-nowrap">
                        Type
                      </label>
                    </div>
                    <select
                      id="job-type"
                      value={jobType}
                      onChange={e => setJobType(e.target.value)}
                      className="matcher-filter-control w-full bg-brand-panel border border-brand-border rounded-xl px-2.5 text-xs text-white transition"
                    >
                      <option value="">Any</option>
                      <option value="FULLTIME">Full Time</option>
                      <option value="PARTTIME">Part Time</option>
                      <option value="INTERN">Intern</option>
                      <option value="CONTRACTOR">Contract</option>
                    </select>
                  </div>

                  {/* Min Score */}
                  <div className="matcher-filter-field">
                    <div className="matcher-filter-label-row">
                      <label htmlFor="min-score" className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider whitespace-nowrap">
                        Min Score
                      </label>
                      <span className="text-[11px] font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">{minScore}%</span>
                    </div>
                    <div className="matcher-filter-control bg-brand-panel border border-brand-border rounded-xl px-3 flex items-center">
                      <input
                        id="min-score"
                        type="range"
                        min="0"
                        max="80"
                        step="5"
                        value={minScore}
                        onChange={e => setMinScore(Number(e.target.value))}
                        aria-valuetext={`${minScore}%`}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Submit Button */}
                  <div className="matcher-filter-submit">
                    <span className="block w-full" title={findDisabledReason || "Find matching jobs for your resume"}>
                      <button
                        type="button"
                        onClick={analyze}
                        disabled={isFindDisabled}
                        aria-describedby={!hasResume || !hasTargetRole ? "find-matches-helper" : undefined}
                        className="matcher-find-btn rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-amber-500 text-slate-950 text-xs font-bold transition shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5"
                      >
                        {loading ? (
                          <>
                            <span className="animate-spin text-sm" aria-hidden="true">⟳</span>
                            <span>Analyzing…</span>
                          </>
                        ) : (
                          <>
                            <span>Find Matches</span>
                            <span className="text-sm font-bold" aria-hidden="true">→</span>
                          </>
                        )}
                      </button>
                    </span>
                  </div>
                </div>

                {/* Inline Resume Validation Error */}
                {resumeError && (
                  <div role="alert" className="mt-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-200 text-xs flex items-center justify-between gap-2">
                    <span>⚠️ {resumeError}</span>
                  </div>
                )}

                {/* Helper text & Privacy note */}
                <div className="mt-3 pt-2.5 border-t border-brand-border/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-[11px] text-slate-300">
                  <p className="flex items-center gap-1.5">
                    <span aria-hidden="true">🔒</span>
                    <span>Your resume is sent to our AI provider to score matches. Not stored unless you click Sync.</span>
                  </p>
                  {findDisabledReason && !loading && (
                    <p id="find-matches-helper" className="text-amber-300 font-medium">
                      {findDisabledReason}
                    </p>
                  )}
                </div>
              </div>

              {/* ── Results area (aria-live) ── */}
              <section aria-live="polite" aria-busy={loading} aria-label="Job match results" className="flex flex-col gap-4">
              {jobs.length > 0 && !loading && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-white">Scored Opportunities</h2>
                      {experienceLevel && (
                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 capitalize">
                          {experienceLevel.replace("_", " ").toLowerCase()}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400 font-mono">
                      {jobs.filter((_, i) => { const sc = results[i]?.semantic?.score ?? results[i]?.score; return sc === undefined || sc >= minScore; }).length} / {jobs.length} visible
                    </span>
                  </div>

                  {/* P1 #4 Fix: items-start prevents neighboring cards from stretching */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                    {jobs.map((job, i) => {
                      const r = results[i];
                      const isOpen = expanded[i];
                      const sc = r?.semantic?.score ?? r?.score;
                      if (sc !== undefined && sc < minScore) return null;
                      const activeSubTab = cardTab[i] || "skills";
                      const scoreColor = sc === undefined
                        ? "bg-brand-surface text-slate-300 border-brand-border"
                        : sc >= 75 ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : sc >= 50 ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                        : "bg-brand-surface text-slate-400 border-brand-border";

                      return (
                        <article key={i} className={`job-card ${isOpen ? "is-open" : ""} overflow-hidden rounded-xl border border-brand-border bg-brand-surface transition-all duration-200`}>
                          {/* P1 #7 Fix: Entire card header clickable with interactive hover state */}
                          <button
                            type="button"
                            onClick={() => setExpanded(p => ({ ...p, [i]: !p[i] }))}
                            aria-expanded={Boolean(isOpen)}
                            className="w-full text-left p-3.5 sm:p-4 flex items-start justify-between gap-2.5 sm:gap-3 cursor-pointer hover:bg-slate-800/40 transition-colors select-none group"
                          >
                            <div className="flex-1 min-w-0">
                              <h3 className="text-sm font-semibold text-white group-hover:text-amber-300 transition leading-snug break-words">
                                {job.title}
                              </h3>
                              <div className="text-xs text-slate-400 mt-0.5 font-medium truncate">{job.company}</div>

                              {/* P1 #5 Badges: salary, date posted, experience, location */}
                              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                {job.location && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200">
                                    📍 {job.location}
                                  </span>
                                )}
                                {job.job_type && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200">
                                    💼 {job.job_type}
                                  </span>
                                )}
                                {job.experience && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-300 font-medium font-mono">
                                    ⏳ {job.experience}
                                  </span>
                                )}
                                {job.salary && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-medium font-mono">
                                    💰 {job.salary}
                                  </span>
                                )}
                                {job.date_posted && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300">
                                    📅 {job.date_posted}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* P0 #1 Score Badge */}
                            <div className="flex flex-col items-end gap-1.5 sm:gap-2 flex-shrink-0">
                              <span className={`text-[11px] font-bold font-mono px-2.5 py-1 rounded-full border ${scoreColor}`}>
                                {sc !== undefined ? `${sc}% Match` : "—"}
                              </span>
                              <span className="text-slate-300 text-xs group-hover:text-white transition" aria-hidden="true">
                                {isOpen ? "▲" : "▼"}
                              </span>
                            </div>
                          </button>

                          {/* P1 #5 & #6 Expanded card details */}
                          {isOpen && (
                            <div className="border-t border-brand-border bg-brand-panel/70 p-3 sm:p-4 flex flex-col gap-3.5 sm:gap-4">

                              {/* Short Description */}
                              {job.description && (
                                <div className="text-xs text-slate-300 leading-relaxed bg-brand-surface/70 border border-brand-border/60 rounded-xl p-3">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                                    Role Summary
                                  </div>
                                  <p className="line-clamp-3">
                                    {job.description}
                                  </p>
                                </div>
                              )}

                              {/* Key Qualifications */}
                              {job.qualifications?.length > 0 && (
                                <div className="text-xs text-slate-300 bg-brand-surface/70 border border-brand-border/60 rounded-xl p-3">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                    Key Requirements
                                  </div>
                                  <ul className="space-y-1 text-[11px]">
                                    {job.qualifications.map((q, qi) => (
                                      <li key={qi} className="flex items-start gap-1.5">
                                        <span className="text-amber-400">•</span>
                                        <span>{q}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {/* P1 #6 Primary Action Bar */}
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 pt-1">
                                <button
                                  type="button"
                                  onClick={() => applyPack(job, i)}
                                  disabled={busy[`ap${i}`]}
                                  className="w-full sm:flex-1 py-2.5 px-3.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition shadow-md shadow-amber-500/10 flex items-center justify-center gap-2 disabled:opacity-50 min-h-[38px]"
                                >
                                  {busy[`ap${i}`] ? (
                                    <>
                                      <span className="animate-spin text-sm">⟳</span>
                                      <span>Generating Pack…</span>
                                    </>
                                  ) : (
                                    <>
                                      <span>📦 Generate Apply Pack</span>
                                      <span className="text-[10px] font-normal opacity-80 hidden xs:inline">(Resume + Cover)</span>
                                    </>
                                  )}
                                </button>

                                <div className="flex items-center gap-2 flex-wrap">
                                  {job.has_valid_link !== false && job.link && job.link !== "#" ? (
                                    <a
                                      href={job.link}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex-1 sm:flex-none py-2 px-3.5 rounded-xl text-xs font-semibold bg-brand-surface hover:bg-slate-700 text-white border border-brand-border transition flex items-center justify-center gap-1.5 min-h-[38px]"
                                    >
                                      <span>Apply Direct</span>
                                      <span>↗</span>
                                    </a>
                                  ) : (
                                    <span
                                      title="Original employer apply URL was missing or invalid"
                                      className="flex-1 sm:flex-none py-2 px-3.5 rounded-xl text-xs font-medium bg-brand-surface/50 text-slate-500 border border-brand-border/60 flex items-center justify-center gap-1.5 min-h-[38px] cursor-not-allowed"
                                    >
                                      Link Unavailable
                                    </span>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => trackJob(job, i)}
                                    disabled={busy[`tr${i}`] || r?.tracked}
                                    title={r?.tracked ? "Saved to your Application Tracker" : "Save this job to your Application Tracker (Saved column)"}
                                    className={`flex-1 sm:flex-none py-2 px-3 rounded-xl text-xs font-medium border transition flex items-center justify-center gap-1.5 disabled:opacity-70 min-h-[38px] ${
                                      r?.tracked
                                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                                        : "bg-brand-surface hover:bg-slate-700 text-slate-200 border-brand-border"
                                    }`}
                                  >
                                    {busy[`tr${i}`] ? "Saving…" : r?.tracked ? "✓ Saved to Tracker" : "📌 Save to Tracker"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setReportingJob(job)}
                                    title="Flag expired, broken, or scam listing"
                                    aria-label={`Report ${job.title} at ${job.company}`}
                                    className="py-2 px-2.5 rounded-xl text-xs font-medium bg-brand-surface hover:bg-rose-500/10 text-slate-400 hover:text-rose-300 border border-brand-border hover:border-rose-500/30 transition min-h-[38px]"
                                  >
                                    🚩
                                  </button>
                                </div>
                              </div>

                              {actionErrors[`tr${i}`] && (
                                <div role="alert" className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex items-center justify-between gap-2">
                                  <span>⚠️ {actionErrors[`tr${i}`]}</span>
                                  <button
                                    type="button"
                                    onClick={() => trackJob(job, i)}
                                    className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 text-[10px] font-bold"
                                  >
                                    ↺ Retry
                                  </button>
                                </div>
                              )}

                              {/* P1 #9 Async Error Alert with Retry */}
                              {actionErrors[`ap${i}`] && (
                                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-2">
                                  <span>⚠️ {actionErrors[`ap${i}`]}</span>
                                  <button
                                    type="button"
                                    onClick={() => applyPack(job, i)}
                                    className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[10px] font-bold"
                                  >
                                    ↺ Retry
                                  </button>
                                </div>
                              )}

                              {/* P1 #6 Unified Deep AI Analysis Panel with Tabs */}
                              <div className="rounded-xl border border-brand-border bg-brand-surface/80 overflow-hidden">
                                {/* Tab Bar */}
                                <div className="flex border-b border-brand-border bg-brand-panel/80 p-1 gap-1 overflow-x-auto no-scrollbar">
                                  {[
                                    { id: "skills", label: "Skills & Roadmap", mobileLabel: "Skills", icon: "◎" },
                                    { id: "semantic", label: "Semantic AI", mobileLabel: "Semantic", icon: "🧠" },
                                    { id: "ats", label: "ATS Check", mobileLabel: "ATS", icon: "❖" },
                                    { id: "prep", label: "Interview Prep", mobileLabel: "Prep", icon: "🎙️" },
                                  ].map(tab => (
                                    <button
                                      key={tab.id}
                                      type="button"
                                      onClick={() => setCardTab(p => ({ ...p, [i]: tab.id }))}
                                      className={`flex-1 min-w-[68px] sm:min-w-[90px] py-1.5 px-2 rounded-lg text-[11px] font-semibold transition flex items-center justify-center gap-1 whitespace-nowrap ${
                                        activeSubTab === tab.id
                                          ? "bg-amber-500/15 border border-amber-500/30 text-amber-300"
                                          : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
                                      }`}
                                    >
                                      <span>{tab.icon}</span>
                                      <span className="hidden xs:inline">{tab.label}</span>
                                      <span className="xs:hidden">{tab.mobileLabel}</span>
                                    </button>
                                  ))}
                                </div>

                                {/* Tab Contents */}
                                <div className="p-3.5">
                                  {/* TAB 1: Skills & Roadmap */}
                                  {activeSubTab === "skills" && (
                                    <div className="space-y-3">
                                      <div className="flex items-center justify-between">
                                        <div className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider">
                                          Skill Match Breakdown — {sc ?? 0}%
                                        </div>
                                        <div className="text-[10px] font-mono text-slate-400">
                                          {r?.matched_skills?.length || 0} matched · {r?.missing?.length || 0} missing
                                        </div>
                                      </div>

                                      {/* Match bar */}
                                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full transition-all duration-300 ${
                                            (sc ?? 0) >= 75 ? "bg-emerald-500" : (sc ?? 0) >= 50 ? "bg-amber-500" : "bg-slate-500"
                                          }`}
                                          style={{ width: `${sc ?? 0}%` }}
                                        />
                                      </div>

                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                        <div>
                                          <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider mb-1.5">
                                            ✓ Matched Skills
                                          </div>
                                          {r?.matched_skills?.length > 0 ? (
                                            <div className="flex flex-wrap gap-1">
                                              {r.matched_skills.map((s, idx) => (
                                                <span key={idx} className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[10px]">
                                                  ✓ {s}
                                                </span>
                                              ))}
                                            </div>
                                          ) : (
                                            <div className="text-[11px] text-slate-500 italic">No direct keyword overlap found</div>
                                          )}
                                        </div>

                                        <div>
                                          <div className="flex items-center justify-between mb-1.5">
                                            <div className="text-[10px] font-bold text-rose-400 uppercase tracking-wider">
                                              ✗ Missing Skills
                                            </div>
                                            {r?.missing?.length > 0 && !r?.roadmap && (
                                              <button
                                                type="button"
                                                onClick={() => skillRoadmap(job, i)}
                                                disabled={busy[`rm${i}`]}
                                                className="text-[10px] text-amber-400 hover:text-amber-300 underline font-medium"
                                              >
                                                {busy[`rm${i}`] ? "Loading…" : "Get Roadmap →"}
                                              </button>
                                            )}
                                          </div>
                                          {r?.missing?.length > 0 ? (
                                            <div className="flex flex-wrap gap-1">
                                              {r.missing.map((s, idx) => (
                                                <span key={idx} className="px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[10px]">
                                                  ✗ {s}
                                                </span>
                                              ))}
                                            </div>
                                          ) : (
                                            <div className="text-[11px] text-slate-500 italic">All key skills matched</div>
                                          )}
                                        </div>
                                      </div>

                                      {/* Roadmap display */}
                                      {r?.roadmap && (
                                        <div className="pt-2 border-t border-brand-border space-y-2 mt-2">
                                          <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                                            Tailored Learning Roadmap
                                          </div>
                                          {r.roadmap.map((item, ri) => (
                                            <div key={ri} className="p-2 rounded-lg bg-brand-panel border border-brand-border/60">
                                              <div className="flex items-center justify-between text-white text-[11px] font-medium mb-1">
                                                <span>{item.skill}</span>
                                                <div className="flex gap-1.5 text-[9px] text-slate-400">
                                                  <span className="px-1 py-0.5 rounded bg-brand-border">{item.level}</span>
                                                  <span>⏱ {item.time}</span>
                                                </div>
                                              </div>
                                              {item.resources?.length > 0 && (
                                                <div className="flex flex-wrap gap-2">
                                                  {item.resources.map((res, rj) => (
                                                    <a key={rj} href={res.url} target="_blank" rel="noreferrer" className="text-[10px] text-amber-400 hover:text-amber-300 underline">
                                                      {res.name} ({res.type})
                                                    </a>
                                                  ))}
                                                </div>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}

                                      {actionErrors[`rm${i}`] && (
                                        <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
                                          <span>{actionErrors[`rm${i}`]}</span>
                                          <button type="button" onClick={() => skillRoadmap(job, i)} className="text-[10px] font-bold text-rose-200 underline">↺ Retry</button>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* TAB 2: Semantic AI */}
                                  {activeSubTab === "semantic" && (
                                    <div className="space-y-3">
                                      {r?.semantic ? (
                                        <div>
                                          <div className="flex items-center justify-between mb-2">
                                            <span className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider">
                                              Semantic Alignment Score
                                            </span>
                                            <span className="font-mono font-bold text-emerald-400 text-xs">
                                              {r.semantic.score}%
                                            </span>
                                          </div>
                                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                            {r.semantic.matched_skills?.map((m, idx) => (
                                              <div key={idx} className="flex items-center justify-between text-[11px] text-slate-300 py-1 border-b border-brand-border/40">
                                                <span><strong className="text-white">{m.skill}</strong> ↔ {m.matched_to}</span>
                                                <span className="font-mono text-emerald-400">{m.relevance}%</span>
                                              </div>
                                            ))}
                                          </div>
                                          {r.semantic.missing_skills?.length > 0 && (
                                            <div className="pt-2 text-[11px]">
                                              <span className="text-slate-400">Missing Concepts: </span>
                                              <span className="text-amber-400 font-medium">{r.semantic.missing_skills.join(", ")}</span>
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="text-center py-4 space-y-2">
                                          <p className="text-xs text-slate-400">
                                            Run deep LLM analysis to evaluate how your resume's experience conceptually maps to this specific job description.
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() => semanticMatch(job, i)}
                                            disabled={busy[`sm${i}`]}
                                            className="px-3.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500 hover:text-slate-950 text-xs font-semibold transition"
                                          >
                                            {busy[`sm${i}`] ? "Evaluating Semantic Fit…" : "🧠 Run Semantic Analysis"}
                                          </button>
                                        </div>
                                      )}
                                      {actionErrors[`sm${i}`] && (
                                        <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
                                          <span>{actionErrors[`sm${i}`]}</span>
                                          <button type="button" onClick={() => semanticMatch(job, i)} className="text-[10px] font-bold text-rose-200 underline">↺ Retry</button>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* TAB 3: ATS Check */}
                                  {activeSubTab === "ats" && (
                                    <div className="space-y-3">
                                      {r?.ats ? (
                                        <div className="space-y-2">
                                          <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">ATS Pass Score</span>
                                            <span className="text-emerald-400 font-bold font-mono">{r.ats.ats_score}%</span>
                                          </div>
                                          <div className="grid grid-cols-3 gap-2 text-center my-2">
                                            {[{l:"Keywords",v:r.ats.keyword_match},{l:"Format",v:r.ats.format_score},{l:"Experience",v:r.ats.experience_match}].map(m => (
                                              <div key={m.l} className="p-2 rounded-lg bg-brand-panel border border-brand-border">
                                                <div className="text-slate-400 text-[10px] uppercase font-semibold">{m.l}</div>
                                                <div className="font-bold text-white text-sm mt-0.5">{m.v}%</div>
                                              </div>
                                            ))}
                                          </div>
                                          {r.ats.strengths?.length > 0 && (
                                            <div className="text-[11px] text-slate-300">
                                              <span className="text-emerald-400 font-semibold">Strengths: </span>
                                              <span>{r.ats.strengths.join(" • ")}</span>
                                            </div>
                                          )}
                                          {r.ats.improvements?.length > 0 && (
                                            <div className="text-[11px] text-slate-300">
                                              <span className="text-amber-400 font-semibold">Recommended Fixes: </span>
                                              <span>{r.ats.improvements.join(" • ")}</span>
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="text-center py-4 space-y-2">
                                          <p className="text-xs text-slate-400">
                                            Simulate enterprise ATS screening to score keyword density, format compatibility, and experience alignment.
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() => atsScore(job, i)}
                                            disabled={busy[`ats${i}`]}
                                            className="px-3.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 text-xs font-semibold transition"
                                          >
                                            {busy[`ats${i}`] ? "Screening Resume…" : "❖ Run ATS Check"}
                                          </button>
                                        </div>
                                      )}
                                      {actionErrors[`ats${i}`] && (
                                        <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
                                          <span>{actionErrors[`ats${i}`]}</span>
                                          <button type="button" onClick={() => atsScore(job, i)} className="text-[10px] font-bold text-rose-200 underline">↺ Retry</button>
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* TAB 4: Interview Prep */}
                                  {activeSubTab === "prep" && (
                                    <div className="space-y-3">
                                      {r?.interviewPrep ? (
                                        <InterviewPrepView data={r.interviewPrep} />
                                      ) : (
                                        <div className="text-center py-4 space-y-2">
                                          <p className="text-xs text-slate-400">
                                            Generate custom interview coaching questions, gap handling strategies, and company-specific STAR talking points.
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() => interviewPrep(job, i)}
                                            disabled={busy[`ip${i}`]}
                                            className="px-3.5 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-500 hover:text-white text-xs font-semibold transition"
                                          >
                                            {busy[`ip${i}`] ? "Generating Guide…" : "🎙️ Generate Interview Prep"}
                                          </button>
                                        </div>
                                      )}
                                      {actionErrors[`ip${i}`] && (
                                        <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
                                          <span>{actionErrors[`ip${i}`]}</span>
                                          <button type="button" onClick={() => interviewPrep(job, i)} className="text-[10px] font-bold text-rose-200 underline">↺ Retry</button>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>

                  {hasMoreJobs && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={loadMoreJobs}
                        disabled={loadingMoreJobs}
                        className="px-5 py-2.5 rounded-xl bg-brand-surface hover:bg-slate-800 border border-brand-border text-xs font-semibold text-amber-300 transition disabled:opacity-50 min-h-[44px]"
                      >
                        {loadingMoreJobs ? "Loading more…" : `Load More Jobs (Page ${jobPage + 1})`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Error state */}
              {matchError && !loading && (
                <div role="alert" className="surface-card p-6 sm:p-8 border border-rose-500/35 bg-rose-500/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-300 text-lg flex-shrink-0" aria-hidden="true">
                      ⚠️
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{matchError.title}</h3>
                      <p className="text-xs text-slate-300 mt-1 max-w-xl">{matchError.message}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={analyze}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition flex-shrink-0"
                  >
                    ↺ Retry
                  </button>
                </div>
              )}

              {/* Empty state */}
              {jobs.length === 0 && !loading && !matchError && (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="text-6xl mb-5" aria-hidden="true">🔍</div>
                  <h3 className="text-lg font-serif text-white mb-2">Ready to find your next role</h3>
                  <p className="text-sm text-slate-300 max-w-md">Upload your resume PDF and enter a target role above, then hit → to score live openings against your profile.</p>
                  <button
                    type="button"
                    onClick={loadDemoResume}
                    className="mt-5 px-4 py-2.5 rounded-xl bg-brand-surface hover:bg-slate-800 border border-amber-500/40 text-amber-300 hover:text-amber-200 text-xs font-semibold transition flex items-center gap-2"
                  >
                    <span aria-hidden="true">✨</span>
                    <span>Try with a demo resume</span>
                  </button>
                </div>
              )}

              {/* Loading state */}
              {loading && (
                <div className="flex flex-col gap-4">
                  <div className="surface-card p-4 sm:p-5 flex items-center gap-3.5 border border-amber-500/30 bg-amber-500/5">
                    <span className="animate-spin text-xl text-amber-400 flex-shrink-0" aria-hidden="true">⟳</span>
                    <div>
                      <p className="text-sm font-medium text-white">Analyzing your resume…</p>
                      {slowRequest ? (
                        <p className="text-xs text-amber-300 mt-0.5">Server is waking up, this can take up to 30–60 seconds</p>
                      ) : (
                        <p className="text-xs text-slate-300 mt-0.5">Scanning live openings and scoring against your skills.</p>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {[0, 1, 2, 3].map((idx) => (
                      <div key={idx} className="surface-card p-4 space-y-3 animate-pulse" aria-hidden="true">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-2 flex-1">
                            <div className="h-4 bg-slate-700/70 rounded w-3/4" />
                            <div className="h-3 bg-slate-800 rounded w-1/3" />
                          </div>
                          <div className="h-6 w-20 bg-slate-700/60 rounded-full" />
                        </div>
                        <div className="flex gap-2">
                          <div className="h-5 w-20 bg-slate-800 rounded" />
                          <div className="h-5 w-16 bg-slate-800 rounded" />
                          <div className="h-5 w-24 bg-slate-800 rounded" />
                        </div>
                      </div>
                    ))}
                  </div>

                  {hasMoreJobs && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={loadMoreJobs}
                        disabled={loadingMoreJobs}
                        className="px-5 py-2.5 rounded-xl bg-brand-surface hover:bg-slate-800 border border-brand-border text-xs font-semibold text-amber-300 transition disabled:opacity-50 min-h-[44px]"
                      >
                        {loadingMoreJobs ? "Loading more…" : `Load More Jobs (Page ${jobPage + 1})`}
                      </button>
                    </div>
                  )}
                </div>
              )}
              </section>
            </div>
          )}

          {/* ── TAB 2: TAILOR & DIFF ── */}
          {activeTab === "tailor" && (
            <div className="flex flex-col gap-4 sm:gap-5">
              <div>
                <h1 className="text-lg sm:text-xl font-serif text-white font-medium tracking-tight">Tailor Studio</h1>
                <p className="text-xs text-slate-400 mt-0.5">Generate a job-specific resume version with visual diff tracking.</p>
              </div>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-5">
                <div className="surface-card p-4 sm:p-5 shadow-xl">
                  <h2 className="text-sm font-semibold text-white mb-3 sm:mb-4">Input</h2>
                  <div className="space-y-3.5 sm:space-y-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 sm:mb-2">Resume PDF</label>
                      <div className="relative border border-dashed border-brand-border hover:border-amber-500/60 rounded-xl p-3 sm:p-4 flex sm:flex-col items-center justify-center gap-2 sm:gap-1 text-center cursor-pointer transition bg-brand-panel min-h-[52px]">
                        <input type="file" accept=".pdf" onChange={e => setTailorFile(e.target.files[0])} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" />
                        <div className="text-xl sm:text-2xl flex-shrink-0">📄</div>
                        <div className="text-[10px] sm:text-[11px] text-slate-400 truncate max-w-[210px] sm:max-w-none">{tailorFile ? `✓ ${tailorFile.name}` : resumeText ? "✓ Using active resume" : "Click to upload"}</div>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 sm:mb-2">Job Description *</label>
                      <textarea rows={6} placeholder="Paste job description here..." value={tailorJD} onChange={e => setTailorJD(e.target.value)} className="w-full bg-brand-panel border border-brand-border rounded-xl p-3 text-xs text-white placeholder-slate-600 transition resize-none" />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                      <button type="button" onClick={tailorResume} disabled={tailorLoading} className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition shadow-lg shadow-amber-500/20 min-h-[40px]">
                        {tailorLoading ? "Tailoring…" : "✦ Generate Tailored Resume"}
                      </button>
                      {tailorResult && (
                        <button type="button" onClick={viewDiff} className="py-2.5 px-4 rounded-xl bg-brand-surface hover:bg-slate-700 text-amber-300 border border-brand-border text-xs font-semibold transition min-h-[40px]">🔍 Diff</button>
                      )}
                    </div>
                  </div>
                </div>

                {tailorResult ? (
                  <div className="surface-card p-4 sm:p-5 shadow-xl flex flex-col gap-3.5 sm:gap-4">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h2 className="text-sm font-semibold text-white">Tailored Output</h2>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleTailorExport("pdf")}
                          disabled={Boolean(exportingFormat)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition"
                        >
                          {exportingFormat === "pdf" ? "Exporting…" : "⬇ PDF"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTailorExport("docx")}
                          disabled={Boolean(exportingFormat)}
                          className="px-3 py-1.5 rounded-lg bg-brand-surface hover:bg-slate-700 disabled:opacity-50 text-amber-300 border border-brand-border text-xs font-semibold transition"
                        >
                          {exportingFormat === "docx" ? "Exporting…" : "⬇ DOCX"}
                        </button>
                        <button
                          type="button"
                          onClick={() => dlTxt(tailorResult, "Tailored_Resume.md")}
                          className="px-2.5 py-1.5 rounded-lg bg-brand-panel hover:bg-slate-800 text-slate-300 border border-brand-border text-xs font-medium transition"
                        >
                          .md
                        </button>
                      </div>
                    </div>
                    {tailorExportError && (
                      <div className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                        {tailorExportError}
                      </div>
                    )}
                    <div className="prose prose-invert max-w-none text-xs leading-relaxed overflow-y-auto max-h-[50vh] sm:max-h-[520px]" dangerouslySetInnerHTML={{ __html: renderFormattedResume(tailorResult) }} />
                  </div>
                ) : (
                  <div className="surface-card p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 min-h-[220px] sm:min-h-[300px]">
                    <div className="text-3xl sm:text-4xl">✨</div>
                    <p className="text-slate-400 text-xs sm:text-sm">Your tailored resume preview will appear here</p>
                  </div>
                )}
              </div>
              {diffData && <div className="surface-card p-4 sm:p-5 shadow-xl"><DiffViewer diffData={diffData} /></div>}
            </div>
          )}

          {/* ── TAB 3: KANBAN ── */}
          {activeTab === "tracker" && (
            <Suspense fallback={<div className="surface-card p-6 text-xs text-slate-400">Loading Kanban Tracker…</div>}>
              <KanbanTracker
                token={session?.access_token}
                apiPost={apiPost}
                resumeText={resumeText}
                onRequireAuth={() => setShowAuthModal(true)}
                onCountChange={setActivePipelineCount}
              />
            </Suspense>
          )}

          {/* ── TAB 4: DIGEST ── */}
          {activeTab === "digest" && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="text-lg sm:text-xl font-serif text-white font-medium tracking-tight">Daily Digest</h1>
                <p className="text-xs text-slate-300 mt-0.5">Configure automated daily job alerts delivered to your inbox.</p>
              </div>
              <Suspense fallback={<div className="surface-card p-6 text-xs text-slate-400">Loading Digest Settings…</div>}>
                <DigestSettings
                  userEmail={user?.email}
                  resumeSkills={resumeSkills}
                  resumeFileName={file ? file.name : resumeMeta?.name ? resumeMeta.name : resumeText ? "Cloud Resume" : ""}
                  token={session?.access_token}
                  apiPost={apiPost}
                  onGoToMatcher={() => setActiveTab("find")}
                />
              </Suspense>
            </div>
          )}

          {/* Mobile Legal & Feedback Footer */}
          <footer className="lg:hidden flex flex-wrap items-center justify-center gap-3 pt-2 text-[11px] text-slate-400">
            <button type="button" onClick={() => setShowFeedbackModal(true)} className="hover:text-amber-300 underline">
              Feedback &amp; Support
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => setLegalDoc("privacy")} className="hover:text-amber-300 underline">
              Privacy &amp; Data
            </button>
            <span aria-hidden="true">·</span>
            <button type="button" onClick={() => setLegalDoc("terms")} className="hover:text-amber-300 underline">
              Terms
            </button>
          </footer>

          <div className="h-20 lg:h-6" />
        </div>
      </main>

      {/* ════ MOBILE BOTTOM TAB BAR ════ */}
      <div className="mobile-tab-bar">
        {[
          { id: "find",    icon: "🔍", label: "Match",  badge: jobs.length > 0 ? jobs.length : null },
          { id: "tailor",  icon: "✨", label: "Tailor", badge: null },
          { id: "tracker", icon: "📌", label: "Track",  badge: activePipelineCount > 0 ? activePipelineCount : null },
          { id: "digest",  icon: "📬", label: "Digest", badge: null },
        ].map(({ id, icon, label, badge }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 px-2 rounded-xl transition ${
              activeTab === id
                ? "text-amber-400 bg-amber-500/10 font-semibold"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span className="text-lg sm:text-xl leading-none">{icon}</span>
            <span className="text-[10px] leading-tight font-medium">{label}</span>
            {badge != null && badge > 0 && (
              <span className="absolute top-0.5 right-1/4 translate-x-1/2 bg-amber-500 text-slate-950 text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center leading-none shadow-sm">
                {badge > 99 ? "99+" : badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Auth Modal */}
      {showAuthModal && (
        <AuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          onSuccess={() => setShowAuthModal(false)}
          onOpenLegal={(doc) => setLegalDoc(doc)}
          onForgotPassword={() => {
            setShowAuthModal(false);
            navigateTo("/forgot-password");
          }}
          onAuthSuccess={(s) => {
            setSession(s);
            setUser(s?.user);
            setShowAuthModal(false);
          }}
        />
      )}

      {/* Lazy Modals */}
      <Suspense fallback={null}>
        {activeApplyPack && (
          <ApplyPackModal
            pack={activeApplyPack}
            onClose={() => setActiveApplyPack(null)}
            onExportResume={handleExportResume}
          />
        )}

        {legalDoc && (
          <LegalModal
            initialDoc={legalDoc}
            user={user}
            onDeleteAccount={handleDeleteAccount}
            onClose={() => setLegalDoc(null)}
          />
        )}

        {showFeedbackModal && (
          <FeedbackModal
            apiPost={apiPost}
            onClose={() => setShowFeedbackModal(false)}
          />
        )}

        {reportingJob && (
          <ReportJobModal
            job={reportingJob}
            apiPost={apiPost}
            onReported={handleJobReported}
            onClose={() => setReportingJob(null)}
          />
        )}
      </Suspense>

      <CookieNotice onOpenPrivacy={() => setLegalDoc("privacy")} />
    </div>
  );
}
