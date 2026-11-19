import React, { useState } from 'react';
import { 
  Mail, 
  Lock, 
  Sparkles, 
  AlertCircle, 
  ArrowRight, 
  ShieldCheck, 
  Eye, 
  EyeOff 
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';


const STAGING_MODE = import.meta.env.VITE_STAGING_INTEGRATION === '1';

interface LoginPageProps {
  eventName?: string;
}

export const LoginPage: React.FC<LoginPageProps> = ({ eventName = 'Company Lucky Draw' }) => {
  const { 
    login, 
    signup, 
    authLoading, 
    authError, 
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSignUpMode, setIsSignUpMode] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [setupCode, setSetupCode] = useState('');
  const [activationLoading, setActivationLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Submit handler: validates input and signs in or creates account
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setFormError('Please enter your email address.');
      return;
    }
    if (STAGING_MODE && isSignUpMode) {
      if (!/^[0-9]{6}$/.test(setupCode)) {
        setFormError('Setup Code must contain exactly 6 digits.');
        return;
      }

      if (password.length < 8 || password.length > 12) {
        setFormError('Password must contain 8 to 12 characters.');
        return;
      }

      setActivationLoading(true);

      try {
        const response = await fetch('/api/auth/activate-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: trimmedEmail.toLowerCase(),
            setupCode,
            password
          })
        });

        const result = await response.json();

        if (!response.ok || result.success !== true) {
          setFormError(
            response.status === 503 && result.error === 'ACTIVATION_NOT_READY'
              ? 'Account activation is not available yet. Please contact Admin.'
              : response.status === 429 || result.error === 'TOO_MANY_ACTIVATION_REQUESTS'
                ? 'Too many activation attempts. Please wait 15 minutes before trying again, or contact Admin.'
                : result.error === 'ACTIVATION_REQUIRES_RECOVERY'
                  ? 'Activation requires Admin assistance. Do not retry.'
                  : 'Unable to activate account. Please verify your email and Setup Code, or contact your event administrator.'
          );
          return;
        }

        setRequestSent(true);
        setIsSignUpMode(false);
        setSetupCode('');
        setPassword('');
      } catch {
        setFormError('Unable to confirm activation. Please contact Admin before retrying.');
      } finally {
        setActivationLoading(false);
      }
      return;
    }

    if (!password) {
      setFormError('Please enter your password.');
      return;
    }
    if (isSignUpMode && password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    if (isSignUpMode) {
      const res = await signup(trimmedEmail, password);
      if (!res.success && res.error) {
        // If user already exists in Supabase Auth, attempt to authenticate with the provided password
        const isAlreadyRegistered =
          res.error.toLowerCase().includes('already registered') ||
          res.error.toLowerCase().includes('already exists');

        if (isAlreadyRegistered) {
          const loginRes = await login(trimmedEmail, password);
          if (!loginRes.success) {
            setIsSignUpMode(false);
            setFormError(
              'This user is already registered. Please enter your existing password to sign in, or contact an administrator to reset your credentials.'
            );
          }
        } else {
          setFormError(res.error);
        }
      }
      return;
    }

    // Standard Sign In
    const res = await login(trimmedEmail, password);
    if (!res.success && res.error) {
      setFormError(res.error);
    }
  };

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden selection:bg-amber-500 selection:text-slate-950">
      {/* Background ambient gala lights */}
      <div className="fixed top-1/4 left-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="fixed bottom-1/4 right-1/4 w-96 h-96 bg-rose-600/10 rounded-full blur-[130px] pointer-events-none" />

      <div className="relative w-full max-w-md bg-gradient-to-b from-slate-900/95 via-slate-900/95 to-slate-950/95 border border-amber-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl gold-border-glow">
        
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold tracking-wider uppercase mb-3">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Secure Access Portal</span>
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          </div>

          <h1 className="font-serif-gala text-2xl sm:text-3xl font-black text-white tracking-wide gold-gradient-text">
            {eventName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
            {isSignUpMode
              ? (STAGING_MODE
                  ? 'Enter your Setup Code and create your password.'
                  : 'Create your password to establish your login credentials.')
              : 'Sign in with your authorized email address to access the lucky draw system.'}
          </p>
        </div>

        {/* Error notification */}
        {(formError || authError) && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="font-semibold text-rose-300">Authentication Notice</div>
              <div className="mt-0.5 leading-relaxed break-words font-mono text-[11px] sm:text-xs">
                {formError || authError}
              </div>
            </div>
          </div>
        )}

        {STAGING_MODE && requestSent && (
          <div className="mb-5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-3 text-sm text-emerald-200">
            Account activated successfully. Sign in using your new password.
          </div>
        )}

        {/* Standard Login / First Time Registration Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Email Address <span className="text-amber-400">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                disabled={authLoading || activationLoading}
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950 text-white placeholder-slate-500 border border-slate-700/80 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 text-sm outline-none transition-all disabled:opacity-50"
              />
            </div>
          </div>

          {STAGING_MODE && isSignUpMode && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                Setup Code (6 digits) <span className="text-amber-400">*</span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={setupCode}
                onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                minLength={6}
                maxLength={6}
                required
                disabled={authLoading || activationLoading}
                placeholder="Enter your Setup Code"
                className="w-full px-4 py-3 rounded-xl bg-slate-950 text-white border border-slate-700/80 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 text-sm outline-none"
              />
            </div>
          )}
          {(
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                Password (8-12 characters) <span className="text-amber-400">*</span>
              </label>
            </div>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                <Lock className="w-4 h-4" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                disabled={authLoading || activationLoading}
                className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-950 text-white placeholder-slate-500 border border-slate-700/80 focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 text-sm outline-none transition-all disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={authLoading || activationLoading}
            className="w-full mt-2 py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-bold text-sm tracking-wider uppercase shadow-lg gold-border-glow transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {(authLoading || activationLoading) ? (
              <>
                <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                <span>Authenticating...</span>
              </>
            ) : isSignUpMode ? (
              <>
                <span>{STAGING_MODE ? 'Activate Account' : 'Create Password & Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                <span>Sign In to Lucky Draw</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          {/* Toggle between Login and First-Time Registration */}
          <div className="mt-5 pt-4 border-t border-slate-800 text-center">
            <button
              type="button"
              onClick={() => {
                setIsSignUpMode(!isSignUpMode);
                setFormError(null);
                setRequestSent(false);
                setSetupCode('');
                setPassword('');
              }}
              className="text-xs text-slate-400 hover:text-amber-300 transition-colors block w-full cursor-pointer"
            >
              {isSignUpMode ? (
                <span>Already set your password? <strong className="text-amber-400 underline underline-offset-2">Sign in</strong></span>
              ) : (
                <span>First time signing in? <strong className="text-amber-400 underline underline-offset-2">Set up password</strong></span>
              )}
            </button>
          </div>
        </form>

        {/* Security badge */}
        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 text-center">
          <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Restricted Access: Only authorized participants and administrators.</span>
        </div>
      </div>
    </div>
  );
};
