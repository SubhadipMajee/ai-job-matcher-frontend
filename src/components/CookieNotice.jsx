import { useState } from "react";

const STORAGE_KEY = "jobsearchos_cookie_ack_v1";

export default function CookieNotice({ onOpenPrivacy }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors in private browsing
    }
    setDismissed(true);
  };

  return (
    <div
      role="region"
      aria-label="Privacy and cookie notice"
      className="fixed bottom-16 lg:bottom-4 right-3 left-3 sm:left-auto sm:max-w-sm z-40 rounded-xl bg-slate-900/95 border border-slate-700/80 p-3.5 shadow-2xl backdrop-blur-md text-xs text-slate-300 flex flex-col gap-2.5"
    >
      <p className="leading-relaxed">
        We use essential session storage for authentication and optional privacy-friendly telemetry to improve stability.{" "}
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="text-amber-400 hover:text-amber-300 underline font-medium"
        >
          Privacy Policy
        </button>
      </p>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={dismiss}
          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold transition min-h-[34px]"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
