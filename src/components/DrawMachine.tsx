import React, { useEffect, useState, useRef } from 'react';
import confetti from 'canvas-confetti';
import { Sparkles, Gift } from 'lucide-react';
import { soundManager } from '../utils/audio';
import { PrizeUnit, DrawRecord } from '../types/draw';

interface DrawMachineProps {
  isSpinning: boolean;
  onSpinComplete: (record: DrawRecord) => void;
  targetRecord: DrawRecord | null;
  samplePrizes: PrizeUnit[];
  remainingCount: number;
}

export const DrawMachine: React.FC<DrawMachineProps> = ({
  isSpinning,
  onSpinComplete,
  targetRecord,
  samplePrizes,
  remainingCount,
}) => {
  const [displayItem, setDisplayItem] = useState<string>('Grand Lucky Draw');
  const [displayCode, setDisplayCode] = useState<string>('???-????');
  const [isDecelerating, setIsDecelerating] = useState<boolean>(false);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Pool of names to cycle through during rapid shuffle
  const itemNames = samplePrizes.length > 0
    ? Array.from(new Set(samplePrizes.map(p => p.item)))
    : ['LUCKY DRAW', 'GOOD LUCK', '2026 GALA', 'FORTUNE', 'SPIN HERE'];

  // Trigger rich festive multi-angle confetti
  const triggerConfetti = () => {
    const count = 200;
    const defaults = {
      origin: { y: 0.7 },
      colors: ['#ffd700', '#f59e0b', '#ef4444', '#10b981', '#6366f1', '#ec4899', '#ffffff'],
    };

    function fire(particleRatio: number, opts: confetti.Options) {
      confetti({
        ...defaults,
        ...opts,
        particleCount: Math.floor(count * particleRatio),
      });
    }

    fire(0.25, {
      spread: 26,
      startVelocity: 55,
    });
    fire(0.2, {
      spread: 60,
    });
    fire(0.35, {
      spread: 100,
      decay: 0.91,
      scalar: 0.8,
    });
    fire(0.1, {
      spread: 120,
      startVelocity: 25,
      decay: 0.92,
      scalar: 1.2,
    });
    fire(0.1, {
      spread: 120,
      startVelocity: 45,
    });
  };

  // Keep confirmed result and callback current without restarting animation.
  const targetRef = useRef(targetRecord);
  const callbackRef = useRef(onSpinComplete);
  const namesRef = useRef(itemNames);
  const finishRef = useRef<(record: DrawRecord) => void>(() => {});
  const completedRef = useRef(false);
  const completionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  targetRef.current = targetRecord;
  callbackRef.current = onSpinComplete;
  namesRef.current = itemNames;

  useEffect(() => {
    if (!isSpinning) {
      if (targetRef.current) {
        setDisplayItem(targetRef.current.prizeItem);
        setDisplayCode(targetRef.current.prizeCode);
      }
      return;
    }

    completedRef.current = false;
    setIsDecelerating(false);

    let stepCount = 0;
    let delay = 60;
    let cancelled = false;

    const finish = (record: DrawRecord) => {
      if (cancelled || completedRef.current) return;
      completedRef.current = true;

      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
        intervalRef.current = null;
      }

      setDisplayItem(record.prizeItem);
      setDisplayCode(record.prizeCode);
      setIsDecelerating(false);

      try {
        soundManager.playFanfare();
        triggerConfetti();
      } catch (error) {
        console.warn('Celebration effects unavailable', error);
      }

      completionTimerRef.current = setTimeout(() => {
        if (!cancelled) callbackRef.current(record);
      }, 900);
    };

    finishRef.current = finish;

    try {
      soundManager.playTension(3.5);
    } catch {
      // Audio failure must not block animation.
    }

    const spin = () => {
      if (cancelled || completedRef.current) return;

      stepCount++;
      const names = namesRef.current;
      const randomIdx = Math.floor(Math.random() * names.length);

      setDisplayItem(names[randomIdx] || 'LUCKY DRAW');
      setDisplayCode('LOT-' + Math.floor(1000 + Math.random() * 9000));

      try {
        soundManager.playTick(1 + (stepCount % 5) * 0.1);
      } catch {
        // Audio failure must not stop animation.
      }

      const confirmedRecord = targetRef.current;

      if (confirmedRecord && stepCount > 38) {
        finish(confirmedRecord);
        return;
      }

      if (confirmedRecord && stepCount > 25) {
        setIsDecelerating(true);
        delay += 35;
      }

      intervalRef.current = setTimeout(spin, delay);
    };

    intervalRef.current = setTimeout(spin, delay);

    return () => {
      cancelled = true;

      if (intervalRef.current) clearTimeout(intervalRef.current);
      if (completionTimerRef.current) clearTimeout(completionTimerRef.current);

      intervalRef.current = null;
      completionTimerRef.current = null;
    };
  }, [isSpinning]);

  // Watchdog only completes a draw with a confirmed database record.
  useEffect(() => {
    if (!isSpinning || !targetRecord) return;

    const watchdog = setTimeout(() => {
      finishRef.current(targetRecord);
    }, 10000);

    return () => clearTimeout(watchdog);
  }, [isSpinning, targetRecord]);

  return (
    <div className="relative w-full max-w-md mx-auto my-4">
      {/* Outer Golden Cabinet Border */}
      <div className={`relative p-1 rounded-3xl bg-gradient-to-b from-amber-300 via-amber-600 to-yellow-800 shadow-2xl transition-all duration-300 ${
        isSpinning ? 'gold-border-glow scale-[1.02]' : ''
      }`}>
        <div className="relative bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 rounded-[22px] p-6 text-center overflow-hidden border border-amber-500/30">
          
          {/* Top Marquee Lamp Bulbs */}
          <div className="flex justify-between items-center px-4 mb-4 min-h-[22px]">
            <span className={`w-3 h-3 rounded-full ${isSpinning ? 'bg-amber-400 animate-ping' : 'bg-amber-500/80 shadow-[0_0_8px_#f59e0b]'}`} />
            {isSpinning && (
              <span className="text-[11px] font-bold uppercase tracking-widest text-amber-400 flex items-center gap-1.5 animate-pulse">
                <Sparkles className="w-3.5 h-3.5" />
                SPINNING...
                <Sparkles className="w-3.5 h-3.5" />
              </span>
            )}
            <span className={`w-3 h-3 rounded-full ${isSpinning ? 'bg-amber-400 animate-ping' : 'bg-amber-500/80 shadow-[0_0_8px_#f59e0b]'}`} />
          </div>

          {/* Central Spinning Reel / Window */}
          <div className="relative h-44 sm:h-48 rounded-2xl bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 border-2 border-amber-500/40 p-4 flex flex-col items-center justify-center shadow-inner overflow-hidden">
            {/* Reel top/bottom shadow overlay for 3D cylinder depth */}
            <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-black/90 to-transparent pointer-events-none z-10" />
            <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/90 to-transparent pointer-events-none z-10" />

            {/* Glowing neon selector line */}
            <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-16 border-y border-amber-400/50 bg-amber-500/5 pointer-events-none z-10 flex items-center justify-between px-2">
              <span className="text-amber-400 text-xs font-bold">▶</span>
              <span className="text-amber-400 text-xs font-bold">◀</span>
            </div>

            {/* Dynamic Content */}
            <div className={`transition-all duration-100 flex flex-col items-center justify-center text-center px-2 z-0 ${
              isSpinning && !isDecelerating ? 'blur-[1px] scale-95 opacity-90' : 'scale-100 opacity-100'
            }`}>
              <div className="mb-2 p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
                <Gift className={`w-8 h-8 ${isSpinning ? 'animate-bounce' : ''}`} />
              </div>
              
              <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight line-clamp-2 max-w-full">
                {displayItem}
              </h3>

              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-slate-950 border border-amber-500/30 text-xs font-mono font-bold text-amber-400 tracking-wider">
                <span>CODE:</span>
                <span className="text-amber-200">{displayCode}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
