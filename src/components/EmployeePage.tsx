import React, { useState, useMemo } from 'react';
import { 
  Sparkles, 
  Gift, 
  Trophy, 
  Ticket, 
  CheckCircle2, 
  ArrowRight, 
  ShieldCheck, 
  Mail, 
  AlertCircle 
} from 'lucide-react';
import { LuckyDrawState, DrawRecord } from '../types/draw';
import { DrawMachine } from './DrawMachine';
import { soundManager } from '../utils/audio';
import { useAuth } from '../contexts/AuthContext';

interface EmployeePageProps {
  state: LuckyDrawState;
  onPerformDraw: (employeeName: string) => Promise<{ success: boolean; record?: DrawRecord; error?: string; message?: string }>;
  onOpenCelebration: (record: DrawRecord) => void;
  onRefreshState?: () => void;
  canDraw?: boolean;
}

export const EmployeePage: React.FC<EmployeePageProps> = ({
  state,
  onPerformDraw,
  onOpenCelebration,
  onRefreshState,
  canDraw = true,
}) => {
  const { user } = useAuth();
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [spinTargetRecord, setSpinTargetRecord] = useState<DrawRecord | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const userEmail = (user?.email || '').trim().toLowerCase();

  // Find if this logged-in email has already drawn in records
  const existingRecord = useMemo(() => {
    if (!userEmail) return null;
    return (
      state.drawRecords.find(
        (r) =>
          (r.employeeEmail && r.employeeEmail.toLowerCase() === userEmail) ||
          r.employeeName.toLowerCase() === userEmail
      ) || null
    );
  }, [userEmail, state.drawRecords]);

  const remainingCount = 0; // Never disclose stock to participants
  const isDrawEnded = !canDraw || state.isEnded || state.canAttemptDraw === false;

  const handleSpinClick = async () => {
    if (!userEmail) {
      setErrorMessage('Please sign in with your email address before spinning.');
      soundManager.playNotice();
      return;
    }

    if (existingRecord) {
      return;
    }

    if (isDrawEnded) {
      setErrorMessage(canDraw ? 'Drawing is currently unavailable.' : 'Administrators may view this page but cannot draw.');
      return;
    }

    setErrorMessage(null);
    setIsSpinning(true);
    setSpinTargetRecord(null);

    // Call server atomic draw endpoint using the authenticated email as the identifier
    const result = await onPerformDraw(user?.email || userEmail);

    if (!result.success) {
      setIsSpinning(false);
      setErrorMessage(result.message || 'Unable to draw prize. Please try again.');
      soundManager.playNotice();
      return;
    }

    // Pass the drawn record to DrawMachine so reel decelerates to the winner
    if (result.record) {
      setSpinTargetRecord(result.record);
    }
  };

  const handleSpinComplete = (record: DrawRecord) => {
    setIsSpinning(false);
    onOpenCelebration(record);
    if (onRefreshState) {
      onRefreshState();
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 py-6 sm:py-10 flex flex-col items-center">
      {/* Event Header */}
      <div className="text-center mb-6 max-w-xl">
        <h1 className="font-serif-gala text-white tracking-tight mb-3 drop-shadow-md flex flex-col items-center">
          <span className="text-5xl sm:text-7xl md:text-8xl lg:text-9xl font-black gold-gradient-text leading-none tracking-wider">
            LUCKY DRAW
          </span>
          <span className="text-2xl sm:text-4xl md:text-5xl font-extrabold text-amber-400/90 tracking-widest mt-2 sm:mt-3">
            2026
          </span>
        </h1>
        <p className="text-slate-300 text-sm sm:text-base">
          Welcome! Each authenticated participant is eligible for one lucky draw prize.
        </p>
      </div>

      {/* DRAW ENDED BANNER */}
      {state.isEnded && canDraw && (
        <div className="w-full max-w-md mb-6 p-6 rounded-3xl bg-gradient-to-r from-red-950/80 via-slate-900/90 to-red-950/80 border-2 border-rose-500/70 text-center shadow-2xl crimson-glow animate-in zoom-in-95">
          <div className="w-14 h-14 mx-auto mb-3 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shadow-inner">
            <Trophy className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-black text-rose-200 tracking-wide font-serif-gala mb-1">
            Lucky Draw Has Ended
          </h2>
          <p className="text-sm text-slate-300">
            All prizes have been awarded! Thank you to everyone for participating.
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
      {errorMessage && !isSpinning && (
        <div className="w-full max-w-md my-4 p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* DRAW CONTROLS & STATUS CARD */}
      <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-7 shadow-2xl backdrop-blur-md mt-4">
        {existingRecord && !isSpinning ? (
          /* ALREADY PARTICIPATED STATE */
          <div className="text-center space-y-4">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold uppercase tracking-wider">
              <CheckCircle2 className="w-4 h-4" />
              <span>ALREADY PARTICIPATED</span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/90 border border-amber-500/30 text-left shadow-inner">
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                Your Awarded Prize
              </div>
              <div className="text-base font-bold text-white mt-1">
                {existingRecord.prizeItem}
              </div>
              <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <span className="font-mono font-bold text-amber-300 flex items-center gap-1">
                  <Ticket className="w-3.5 h-3.5" />
                  <span>{existingRecord.prizeCode}</span>
                </span>
                <span className="text-[11px] text-slate-400">
                  {existingRecord.formattedTime}
                </span>
              </div>
            </div>

            <button
              onClick={() => onOpenCelebration(existingRecord)}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500/20 to-yellow-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 text-amber-300 text-xs font-bold border border-amber-500/40 transition-all flex items-center justify-center gap-2"
            >
              <span>View Prize Voucher</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          /* SPIN ACTION STATE */
          <div>
            {/* Authenticated user badge */}
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 mb-4 text-xs">
              <span className="text-slate-400 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-amber-400" />
                <span>Drawing as:</span>
              </span>
              <span className="font-semibold text-white font-mono truncate max-w-[240px]">
                {user?.email || 'Authenticated User'}
              </span>
            </div>

            {/* SPIN BUTTON */}
            <button
              onClick={handleSpinClick}
              disabled={isDrawEnded || isSpinning}
              className={`w-full relative group overflow-hidden rounded-2xl py-4 px-6 font-extrabold text-base sm:text-lg tracking-wider uppercase transition-all duration-200 shadow-xl ${
                isDrawEnded || isSpinning
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/60'
                  : 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 gold-border-glow active:scale-[0.98]'
              }`}
            >
              {/* Button shimmer */}
              {!isDrawEnded && !isSpinning && (
                <div className="absolute inset-0 -translate-x-full group-hover:translate-x-full duration-1000 bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform pointer-events-none" />
              )}

              <div className="flex items-center justify-center gap-2">
                {isSpinning ? (
                  <>
                    <Sparkles className="w-5 h-5 animate-spin" />
                    <span>SPINNING FOR PRIZE...</span>
                  </>
                ) : isDrawEnded ? (
                  <span>{canDraw ? 'DRAW UNAVAILABLE' : 'ADMIN VIEW ONLY'}</span>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5 text-slate-950" />
                    <span>SPIN HERE</span>
                    <Sparkles className="w-5 h-5 text-slate-950" />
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
        )}
      </div>
    </div>
  );
};
