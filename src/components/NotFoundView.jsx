export default function NotFoundView({ onGoHome }) {
  return (
    <div className="min-h-screen bg-[#080C14] text-slate-200 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl bg-[#101827] border border-[#1D2A3F] p-6 sm:p-8 text-center shadow-2xl space-y-4">
        <div className="text-4xl font-mono font-bold text-amber-400">404</div>
        <h1 className="text-xl font-serif font-medium text-white">Page not found</h1>
        <p className="text-xs text-slate-300 leading-relaxed">
          The route <span className="font-mono text-slate-200">{window.location.pathname}</span> does not exist in Job Search OS.
        </p>
        <button
          type="button"
          onClick={onGoHome}
          className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition min-h-[44px]"
        >
          Return to Job Matcher
        </button>
      </div>
    </div>
  );
}
