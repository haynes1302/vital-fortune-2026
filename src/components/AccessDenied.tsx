import React from 'react';
import { ShieldAlert, LogOut, Mail, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const AccessDenied: React.FC = () => {
  const { user, logout, refreshAuthorization, authLoading } = useAuth();

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col justify-center items-center px-4 py-12 relative selection:bg-amber-500 selection:text-slate-950">
      {/* Top right Logout button */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20">
        <button
          onClick={() => logout()}
          className="flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/90 border border-rose-500/50 hover:border-rose-400 text-rose-200 hover:text-white text-xs sm:text-sm font-bold transition-all shadow-md active:scale-95 cursor-pointer"
        >
          <LogOut className="w-4 h-4 text-rose-400" />
          <span>Logout</span>
        </button>
      </div>

      <div className="fixed top-1/3 left-1/2 -translate-x-1/2 w-96 h-96 bg-rose-600/10 rounded-full blur-[140px] pointer-events-none" />

      <div className="relative w-full max-w-md bg-gradient-to-b from-slate-900/95 via-slate-900/95 to-slate-950/95 border-2 border-rose-500/50 rounded-3xl p-6 sm:p-8 text-center shadow-2xl backdrop-blur-xl crimson-glow">
        
        {/* Warning Icon */}
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
          <ShieldAlert className="w-8 h-8" />
        </div>

        {/* Required Exact Message */}
        <h2 className="text-xl sm:text-2xl font-bold text-white mb-2 font-serif-gala">
          Access Denied
        </h2>
        
        <div className="p-4 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-sm font-semibold mb-5">
          Your email is not authorized to access this application.
        </div>

        <p className="text-xs text-slate-400 mb-6 leading-relaxed">
          Signed in as <strong className="text-slate-200 font-mono">{user?.email}</strong>.<br />
          If you believe this is an error, please contact your event administrator or HR to request authorization.
        </p>

        {/* Action Buttons */}
        <div className="space-y-3">
          <button
            onClick={() => refreshAuthorization()}
            disabled={authLoading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700/80 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 text-amber-400 ${authLoading ? 'animate-spin' : ''}`} />
            <span>Check Authorization Again</span>
          </button>

          <button
            onClick={() => logout()}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/50 text-rose-200 text-xs font-bold transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out & Switch Account</span>
          </button>
        </div>
      </div>
    </div>
  );
};
