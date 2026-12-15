import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || "Unexpected rendering error." };
  }

  componentDidCatch(error, info) {
    console.error("UI ErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080C14] text-slate-200 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#101827] border border-[#1D2A3F] p-6 sm:p-8 text-center shadow-2xl space-y-4">
            <div className="w-12 h-12 mx-auto rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-300 text-2xl">
              500
            </div>
            <h1 className="text-xl font-serif font-medium text-white">Something went wrong</h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              The workspace ran into an unexpected error. Your cloud-saved resume and tracker data remain safe.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition min-h-[44px]"
              >
                Reload Workspace
              </button>
              <a
                href="/"
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0D1320] hover:bg-slate-800 border border-[#1D2A3F] text-slate-200 text-xs font-semibold transition flex items-center justify-center min-h-[44px]"
              >
                Go Home
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
