import React, { useEffect, useRef } from 'react';
import { Trophy, Sparkles, X, Calendar, Ticket, Gift } from 'lucide-react';
import gsap from 'gsap';
import { DrawRecord } from '../types/draw';

interface CelebrationModalProps {
  record: DrawRecord;
  onClose: () => void;
  eventName: string;
}

export const CelebrationModal: React.FC<CelebrationModalProps> = ({
  record,
  onClose,
  eventName: _eventName,
}) => {
  const prizeRef = useRef<HTMLDivElement>(null);
  const isTopPrize = record.prizeItem.toUpperCase().startsWith('TOP') || record.prizeCode.toUpperCase().startsWith('TOP-');

  useEffect(() => {
    const prize = prizeRef.current;
    if (!prize) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tween = gsap.fromTo(prize, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.7, ease: 'power2.out', delay: 0.15 });
    return () => { tween.kill(); };
  }, [record.prizeItem]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md overflow-y-auto">
      <div className={`glass-panel relative my-auto w-full p-6 text-center sm:p-8 ${isTopPrize ? 'max-w-4xl' : 'max-w-2xl'}`}>
        {/* Decorative background glows */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-80 h-80 bg-amber-500/25 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 right-0 w-72 h-72 bg-yellow-500/20 rounded-full blur-3xl pointer-events-none" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full bg-slate-800/60 hover:bg-slate-700/80 transition-colors z-20 cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Top Trophy Icon */}
        <div className="relative mx-auto mb-3 w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-600 to-yellow-300 shadow-xl gold-border-glow animate-bounce">
          <Trophy className="w-8 h-8 sm:w-10 sm:h-10 text-slate-950" />
          <div className="absolute -top-1 -right-1">
            <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-yellow-200 fill-yellow-200 animate-spin" style={{ animationDuration: '6s' }} />
          </div>
        </div>

        {/* CONGRATULATIONS! Heading (Large, bold, safely contained within borders) */}
        <div className="w-full px-3 sm:px-6 flex justify-center items-center mb-2">
          <h1 className="font-serif-gala text-2xl sm:text-3xl md:text-4xl lg:text-[2.5rem] font-black tracking-normal sm:tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-yellow-200 via-amber-300 to-yellow-400 uppercase drop-shadow-[0_2px_15px_rgba(245,158,11,0.5)] leading-tight max-w-full text-center">
            CONGRATULATIONS!
          </h1>
        </div>

        {/* Employee Email / Name */}
        <h2 className="text-base sm:text-lg font-bold text-slate-200 tracking-wide mb-1 font-mono break-all px-2">
          {record.employeeEmail || record.employeeName}
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 mb-5">
          You have won an official prize as per below:
        </p>

        {/* Prize Voucher Card with Vertical Display for Code (Top) and Prize Name (Bottom - Taller & Much Bigger) */}
        <div className="voucher-printable relative bg-slate-950/90 border-2 border-amber-500/50 rounded-2xl p-5 sm:p-6 mb-5 text-left shadow-inner">
          <div className="flex flex-col gap-3.5 sm:gap-4">
            {/* Top Box: Prize Code (Compact) */}
            <div className="p-3.5 sm:p-4 rounded-xl bg-slate-900/90 border border-amber-500/40 flex flex-col justify-center items-center text-center">
              <span className="text-xs uppercase tracking-wider text-amber-400/90 font-bold flex items-center gap-1.5 mb-1.5">
                <Ticket className="w-3.5 h-3.5 text-amber-400" />
                <span>Prize Code</span>
              </span>
              <div className="font-mono text-xl sm:text-2xl lg:text-3xl font-black text-amber-300 tracking-wider break-all select-all leading-tight">
                {record.prizeCode}
              </div>
            </div>

            {/* Bottom Box: Awarded Prize (Taller Box with Giant Headline Text Larger than Congratulations) */}
            <div className="p-6 sm:p-10 rounded-2xl bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border-2 border-amber-400/60 shadow-[0_0_30px_rgba(245,158,11,0.25)] flex flex-col justify-center items-center text-center min-h-[170px] sm:min-h-[210px]">
              <span className="text-xs sm:text-sm uppercase tracking-widest text-amber-400 font-bold flex items-center gap-2 mb-3">
                <Gift className="w-4 h-4 text-amber-400" />
                <span>Awarded Prize</span>
              </span>
              <div ref={prizeRef} className="font-serif-gala text-3xl sm:text-5xl md:text-6xl lg:text-7xl font-black text-white tracking-tight break-words leading-none text-center">
                {record.prizeItem}
              </div>
            </div>
          </div>

          {/* Timestamp footer */}
          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>{record.formattedTime}</span>
            </span>
            <span className="text-emerald-400 font-semibold flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>Verified & Recorded</span>
            </span>
          </div>
        </div>

        {/* Instructions */}
        <p className="text-xs text-slate-400 mb-5 bg-slate-900/50 rounded-xl p-3 border border-slate-800">
          <strong className="text-slate-200">How to claim:</strong> Screenshot this official voucher or present your prize code to event organizers.
        </p>

        {/* Action Button: Done */}
        <div className="space-y-2.5 max-w-sm mx-auto">
          <button
            onClick={onClose}
            className="brand-gradient w-full cursor-pointer rounded-xl py-3.5 text-sm font-bold transition-colors duration-200"
          >
            Wonderful, Thank You!
          </button>
        </div>
      </div>
    </div>
  );
};
