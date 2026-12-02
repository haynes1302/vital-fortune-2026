import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Trophy,
  Ticket,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Mail,
  AlertCircle,
} from "lucide-react";
import { LuckyDrawState, DrawRecord } from "../types/draw";
import { DrawMachine } from "./DrawMachine";
import { DismissibleNotice } from "./DismissibleNotice";
import { soundManager } from "../utils/audio";
import { useAuth } from "../contexts/AuthContext";

interface EmployeePageProps {
  state: LuckyDrawState;
  stateConfirmed?: boolean;
  stateNotice?: string | null;
  onPerformDraw: (employeeName: string) => Promise<{
    success: boolean;
    record?: DrawRecord;
    error?: string;
    message?: string;
  }>;
  onOpenCelebration: (record: DrawRecord) => void;
  onRefreshState?: () => void | Promise<boolean>;
  canDraw?: boolean;
}

export const EmployeePage: React.FC<EmployeePageProps> = ({
  state,
  stateConfirmed = true,
  stateNotice = null,
  onPerformDraw,
  onOpenCelebration,
  onRefreshState,
  canDraw = true,
}) => {
  const { user } = useAuth();
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [spinTargetRecord, setSpinTargetRecord] = useState<DrawRecord | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [drawUnconfirmed, setDrawUnconfirmed] = useState(false);
  const spinLockRef = useRef(false);

  const userEmail = (user?.email || "").trim().toLowerCase();

  // Find if this logged-in email has already drawn in records
  const existingRecord = useMemo(() => {
    if (!userEmail) return null;
    return (
      state.drawRecords.find(
        (r) =>
          (r.employeeEmail && r.employeeEmail.toLowerCase() === userEmail) ||
          r.employeeName.toLowerCase() === userEmail,
      ) || null
    );
  }, [userEmail, state.drawRecords]);

  const remainingCount = 0; // Never disclose stock to participants
  const statusReady = stateConfirmed && state.participantStateLoaded !== false;
  const drawClosed = statusReady && state.isEnded;
  const spinLocked =
    !statusReady || drawUnconfirmed || drawClosed || isSpinning || !canDraw;

  useEffect(() => {
    if (stateConfirmed && state.participantStateLoaded) {
      setDrawUnconfirmed(false);
    }
  }, [
    stateConfirmed,
    state.participantStateLoaded,
    state.drawRecords,
    state.lastUpdated,
  ]);

  const handleSpinClick = async () => {
    if (spinLockRef.current || drawUnconfirmed || !statusReady) return;

    if (!userEmail) {
      setErrorMessage(
        "Please sign in with your email address before spinning.",
      );
      soundManager.playNotice();
      return;
    }

    if (existingRecord) {
      return;
    }

    if (!canDraw || drawClosed) {
      setErrorMessage(
        canDraw
          ? "Drawing is currently unavailable."
          : "Administrators may view this page but cannot draw.",
      );
      return;
    }

    spinLockRef.current = true;
    setErrorMessage(null);
    setIsSpinning(true);
    setSpinTargetRecord(null);

    try {
      const result = await onPerformDraw(user?.email || userEmail);

      if (!result.success) {
        if (
          result.error === "NETWORK_UNCONFIRMED" ||
          result.error === "DRAW_UNCONFIRMED"
        ) {
          setDrawUnconfirmed(true);
        }
        setIsSpinning(false);
        setErrorMessage(
          result.message ||
            "Unable to draw. Check your status before trying again.",
        );
        soundManager.playNotice();
        return;
      }

      if (result.record) {
        setSpinTargetRecord(result.record);
      }
    } finally {
      spinLockRef.current = false;
    }
  };

  const handleSpinComplete = (record: DrawRecord) => {
    setIsSpinning(false);
    onOpenCelebration(record);
    if (onRefreshState) {
      onRefreshState();
    }
  };

  if (existingRecord && !isSpinning) {
    return (
      <div className="rise-in flex min-h-[70vh] w-full items-center justify-center px-4 py-10">
        <div className="glass-panel w-full max-w-md p-6 text-center sm:p-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            <span>Already participated</span>
          </div>

          <div className="mt-4 rounded-2xl border border-[#FFCD00]/30 bg-slate-950/90 p-4 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Your Awarded Prize
            </div>
            <div className="mt-1 text-base font-bold text-white">
              {existingRecord.prizeItem}
            </div>
            <div className="mt-2 flex items-center justify-center gap-3 border-t border-slate-800/80 pt-2 text-xs">
              <span className="flex items-center gap-1 font-mono font-bold text-[#FFCD00]">
                <Ticket className="h-3.5 w-3.5" />
                <span>{existingRecord.prizeCode}</span>
              </span>
              <span className="text-[11px] text-slate-400">
                {existingRecord.formattedTime}
              </span>
            </div>
          </div>

          <button
            onClick={() => onOpenCelebration(existingRecord)}
            className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#FFCD00]/40 bg-[#FFCD00]/15 py-3 text-xs font-bold text-[#FFCD00] transition-colors duration-200 hover:bg-[#FFCD00]/25"
          >
            <span>View Prize Voucher</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rise-in w-full max-w-4xl mx-auto px-4 py-6 sm:py-10 flex flex-col items-center">
      {/* Event Header */}
      <div className="mb-6 max-w-xl text-center">
        <h1 className="mb-3">
          <span className="gold-gradient-text block text-4xl font-medium tracking-tight sm:text-6xl lg:text-8xl">
            Lucky Draw
          </span>
          <span className="mt-2 block text-4xl font-medium tracking-[0.22em] text-[#FFCD00]">
            2026
          </span>
        </h1>
        <p className="text-slate-300 text-sm sm:text-base">
          Welcome! Each authenticated participant is eligible for one lucky draw
          prize.
        </p>
      </div>

      <DismissibleNotice
        message={stateNotice}
        className="mb-4 max-w-md rounded-xl border border-amber-500/40 bg-amber-950/70 p-3.5 text-sm text-amber-100"
      >
        <span className="flex items-center justify-between gap-3">
          <span>{stateNotice}</span>
          {onRefreshState && (
            <span
              role="button"
              onClick={(event) => {
                event.stopPropagation();
                void onRefreshState();
              }}
              className="shrink-0 underline font-semibold"
            >
              Retry
            </span>
          )}
        </span>
      </DismissibleNotice>

      <DismissibleNotice
        message={
          drawUnconfirmed
            ? "The draw result is unconfirmed. Spin stays locked until a confirmed status check shows you have not drawn."
            : null
        }
        className="mb-4 max-w-md rounded-xl border border-amber-500/40 bg-amber-950/70 p-3.5 text-sm text-amber-100"
      >
        <span>
          The draw result is unconfirmed. Spin stays locked until a confirmed
          status check shows you have not drawn.
        </span>
      </DismissibleNotice>

      {/* DRAW ENDED BANNER */}
      {state.isEnded && canDraw && statusReady && (
        <div className="w-full max-w-md mb-6 p-6 rounded-3xl bg-gradient-to-r from-red-950/80 via-slate-900/90 to-red-950/80 border-2 border-rose-500/70 text-center shadow-2xl crimson-glow animate-in zoom-in-95">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-inner">
            <Trophy className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-black text-rose-200 tracking-wide font-serif-gala mb-1">
            Lucky Draw Has Ended
          </h2>
          <p className="text-sm text-slate-300">
            All prizes have been awarded! Thank you to everyone for
            participating.
          </p>
        </div>
      )}

      {/* REEL / VAULT MACHINE */}
      <DrawMachine
        isSpinning={isSpinning}
        onSpinComplete={handleSpinComplete}
        targetRecord={spinTargetRecord}
        samplePrizes={[]}
        remainingCount={remainingCount}
      />

      {/* Error message */}
      <DismissibleNotice
        message={errorMessage && !isSpinning ? errorMessage : null}
        className="my-4 max-w-md rounded-xl border border-rose-500/40 bg-rose-950/70 p-3.5 text-xs text-rose-200"
      >
        <span className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </span>
      </DismissibleNotice>

      {/* DRAW CONTROLS & STATUS CARD */}
      <div className="glass-panel mt-4 w-full max-w-md p-6 sm:p-7">
        <div>
          {/* Authenticated user badge */}
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 mb-4 text-xs">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-amber-400" />
              <span>Drawing as:</span>
            </span>
            <span className="font-semibold text-white font-mono truncate max-w-[240px]">
              {user?.email || "Authenticated User"}
            </span>
          </div>

          {/* SPIN BUTTON */}
          <button
            onClick={handleSpinClick}
            disabled={spinLocked}
            className={`group relative w-full overflow-hidden rounded-2xl py-4 px-6 text-base font-medium tracking-wide transition-all duration-300 ${
              spinLocked
                ? "cursor-not-allowed border border-slate-700/60 bg-slate-800 text-slate-500"
                : "brand-gradient cursor-pointer"
            }`}
          >
            {/* Button shimmer */}
            {!spinLocked && (
              <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full duration-1000 bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform pointer-events-none" />
            )}

            <div className="flex items-center justify-center gap-2">
              {isSpinning ? (
                <>
                  <Sparkles className="w-5 h-5 animate-spin" />
                  <span>SPINNING FOR PRIZE...</span>
                </>
              ) : drawClosed ? (
                <span>Draw Unavailable</span>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  <span>Spin Now</span>
                  <Sparkles className="h-5 w-5" />
                </>
              )}
            </div>
          </button>

          {/* Fair & atomic subtext */}
          <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-400 text-center">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <span>One draw per authenticated email address.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
