import React, { useState } from "react";
import { motion } from "motion/react";
import {
  Mail,
  Lock,
  Sparkles,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { DismissibleNotice } from "./DismissibleNotice";

const STAGING_MODE = import.meta.env.VITE_STAGING_INTEGRATION === "1";

interface LoginPageProps {
  eventName?: string;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  eventName = "Company Lucky Draw",
}) => {
  const { login, signup, authLoading, authError } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSignUpMode, setIsSignUpMode] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [setupCode, setSetupCode] = useState("");
  const [showSetupCode, setShowSetupCode] = useState(false);
  const [activationLoading, setActivationLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Submit handler: validates input and signs in or creates account
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setFormError("Please enter your email address.");
      return;
    }
    if (STAGING_MODE && isSignUpMode) {
      if (!/^[0-9]{6}$/.test(setupCode)) {
        setFormError("Setup Code must contain exactly 6 digits.");
        return;
      }

      if (password.length < 8 || password.length > 12) {
        setFormError("Password must contain 8 to 12 characters.");
        return;
      }

      setActivationLoading(true);

      try {
        const response = await fetch("/api/auth/activate-account", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: trimmedEmail.toLowerCase(),
            setupCode,
            password,
          }),
        });

        const result = await response.json();

        if (!response.ok || result.success !== true) {
          setFormError(
            response.status === 503 && result.error === "ACTIVATION_NOT_READY"
              ? "Account activation is not available yet. Please contact Admin."
              : response.status === 429 ||
                  result.error === "TOO_MANY_ACTIVATION_REQUESTS"
                ? "Too many activation attempts. Please wait 15 minutes before trying again, or contact Admin."
                : result.error === "ACTIVATION_REQUIRES_RECOVERY"
                  ? "Activation requires Admin assistance. Do not retry."
                  : result.error === "INVALID_SETUP_CODE"
                    ? "That setup code does not match this email. Check the code and try again. Other people can still activate and sign in."
                    : "Unable to activate account. Please verify your email and Setup Code, or contact your event administrator.",
          );
          return;
        }

        setRequestSent(true);
        setIsSignUpMode(false);
        setSetupCode("");
        setPassword("");
      } catch {
        setFormError(
          "Unable to confirm activation. Please contact Admin before retrying.",
        );
      } finally {
        setActivationLoading(false);
      }
      return;
    }

    if (!password) {
      setFormError("Please enter your password.");
      return;
    }
    if (isSignUpMode && password.length < 6) {
      setFormError("Password must be at least 6 characters.");
      return;
    }

    if (isSignUpMode) {
      const res = await signup(trimmedEmail, password);
      if (!res.success && res.error) {
        // If user already exists in Supabase Auth, attempt to authenticate with the provided password
        const isAlreadyRegistered =
          res.error.toLowerCase().includes("already registered") ||
          res.error.toLowerCase().includes("already exists");

        if (isAlreadyRegistered) {
          const loginRes = await login(trimmedEmail, password);
          if (!loginRes.success) {
            setIsSignUpMode(false);
            setFormError(
              "This user is already registered. Please enter your existing password to sign in, or contact an administrator to reset your credentials.",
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
    <div className="min-h-screen text-[#f4efe4] flex items-center px-4 py-12 sm:px-8">
      <div className="mx-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="max-w-xl"
        >
          <p className="text-xs font-medium uppercase tracking-[0.28em] text-[#FFCD00]">
            Vital Fortune 2026
          </p>
          <h1 className="font-serif-gala mt-4 text-5xl leading-none text-[#f4efe4] sm:text-7xl">
            One draw.
            <br />
            One prize.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-[#f4efe4]">
            Authorized guests enter with the email on the list. First-time
            guests activate with the six-digit setup code from the admin.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 text-xs text-[#f4efe4]/80">
            <span className="glass-panel px-3 py-2">Authorized list only</span>
            <span className="glass-panel px-3 py-2">One prize per person</span>
          </div>
        </motion.section>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: "easeOut" }}
          className="glass-panel relative w-full p-6 sm:p-8"
        >
          <div className="mb-7">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#FFCD00]/30 bg-[#FFCD00]/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-[#FFCD00]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isSignUpMode ? "Activate account" : "Sign in"}</span>
            </div>
            <h2 className="font-serif-gala text-3xl text-white">{eventName}</h2>
            <p className="mt-1.5 text-xs text-[#f4efe4]/70 sm:text-sm">
              {isSignUpMode
                ? STAGING_MODE
                  ? "Enter your Setup Code and create your password."
                  : "Create your password to establish your login credentials."
                : "Sign in with your authorized email address to access the lucky draw system."}
            </p>
          </div>

          {/* Error notification */}
          <DismissibleNotice
            message={formError || authError}
            className="mb-5 rounded-xl border border-rose-500/40 bg-rose-950/70 p-3.5 text-xs text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div className="flex-1">
                <div className="font-semibold text-rose-300">
                  Authentication Notice
                </div>
                <div className="mt-0.5 break-words font-mono text-[11px] leading-relaxed sm:text-xs">
                  {formError || authError}
                </div>
              </div>
            </div>
          </DismissibleNotice>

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
                  className="glass-field w-full pl-10 pr-4 py-3 text-white placeholder-slate-500 outline-none transition-colors duration-200 focus:border-[#FFCD00] disabled:opacity-50"
                />
              </div>
            </div>

            {STAGING_MODE && isSignUpMode && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Setup Code (6 digits){" "}
                  <span className="text-amber-400">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showSetupCode ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={setupCode}
                    onChange={(e) =>
                      setSetupCode(
                        e.target.value.replace(/\D/g, "").slice(0, 6),
                      )
                    }
                    minLength={6}
                    maxLength={6}
                    required
                    disabled={authLoading || activationLoading}
                    placeholder="Enter your Setup Code"
                    className="glass-field w-full py-3 pl-4 pr-10 text-white outline-none transition-colors duration-200 focus:border-[#FFCD00]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupCode((current) => !current)}
                    className="absolute inset-y-0 right-0 flex cursor-pointer items-center pr-3.5 text-slate-500 transition-colors hover:text-slate-300"
                    aria-label={
                      showSetupCode ? "Hide setup code" : "Show setup code"
                    }
                  >
                    {showSetupCode ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}
            {
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                    {STAGING_MODE && isSignUpMode
                      ? "Password (8-12 characters)"
                      : "Password"}{" "}
                    <span className="text-amber-400">*</span>
                  </label>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    disabled={authLoading || activationLoading}
                    className="glass-field w-full pl-10 pr-10 py-3 text-white placeholder-slate-500 outline-none transition-colors duration-200 focus:border-[#FFCD00] disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            }

            {/* Submit Button */}
            <button
              type="submit"
              disabled={authLoading || activationLoading}
              className="brand-gradient mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-bold tracking-wide transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {authLoading || activationLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : isSignUpMode ? (
                <>
                  <span>
                    {STAGING_MODE
                      ? "Activate Account"
                      : "Create Password & Sign In"}
                  </span>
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
                  setSetupCode("");
                  setPassword("");
                }}
                className="text-xs text-slate-400 hover:text-amber-300 transition-colors block w-full cursor-pointer"
              >
                {isSignUpMode ? (
                  <span>
                    Already set your password?{" "}
                    <strong className="text-amber-400 underline underline-offset-2">
                      Sign in
                    </strong>
                  </span>
                ) : (
                  <span>
                    First time signing in?{" "}
                    <strong className="text-amber-400 underline underline-offset-2">
                      Set up password
                    </strong>
                  </span>
                )}
              </button>
            </div>
          </form>

          {/* Security badge */}
          <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 text-center">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              Restricted Access: Only authorized participants and
              administrators.
            </span>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
