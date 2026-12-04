import React, { useEffect, useState, useRef } from 'react';
import confetti from 'canvas-confetti';
import gsap from 'gsap';
import { Gift } from 'lucide-react';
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
  const reelRef = useRef<HTMLDivElement>(null);
  const reelTweenRef = useRef<gsap.core.Tween | null>(null);
  const [reelItems, setReelItems] = useState<string[]>([]);
  const reduceMotion = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Pool of names to cycle through during rapid shuffle
  const itemNames = samplePrizes.length > 0
    ? Array.from(new Set(samplePrizes.map(p => p.item)))
    : ['LUCKY DRAW', 'GOOD LUCK', '2026 GALA', 'FORTUNE', 'SPIN HERE'];

  // Trigger rich festive multi-angle confetti
  const triggerConfetti = () => {
    const count = 200;
    const defaults = {
      origin: { y: 0.7 },
    colors: ['#FFCD00', '#FFE566', '#E0A800', '#F5F7FA', '#3B82F6'],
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
    let cancelled = false;
    let recordSeenAt = 0;
    const spinStartedAt = Date.now();

    const finish = (record: DrawRecord) => {
      if (cancelled || completedRef.current) return;
      completedRef.current = true;

      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
        intervalRef.current = null;
      }
      reelTweenRef.current?.kill();
      reelTweenRef.current = null;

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
      }, 280);
    };

    finishRef.current = finish;

    try {
      soundManager.playTension(1.2);
    } catch {
      // Audio failure must not block animation.
    }

    const spin = () => {
      if (cancelled || completedRef.current) return;

      stepCount++;
      const names = namesRef.current;
      const smoothReel = typeof window.matchMedia === 'function'
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!smoothReel) {
        const randomIdx = Math.floor(Math.random() * names.length);
        setDisplayItem(names[randomIdx] || 'LUCKY DRAW');
        setDisplayCode('LOT-' + Math.floor(1000 + Math.random() * 9000));
      }

      if (stepCount % 3 === 0) {
        try {
          soundManager.playTick(1 + (stepCount % 5) * 0.1);
        } catch {
          // Audio failure must not stop animation.
        }
      }

      const confirmedRecord = targetRef.current;
      const now = Date.now();
      if (confirmedRecord && recordSeenAt === 0) recordSeenAt = now;
      const spunLongEnough = now - spinStartedAt >= 700;
      const settled = recordSeenAt > 0 && now - recordSeenAt >= 280;

      if (confirmedRecord && spunLongEnough && settled) {
        finish(confirmedRecord);
        return;
      }

      if (confirmedRecord) {
        setIsDecelerating(true);
        if (reelTweenRef.current) reelTweenRef.current.timeScale(0.55);
      }

      intervalRef.current = setTimeout(spin, confirmedRecord ? 50 : 32);
    };

    intervalRef.current = setTimeout(spin, 0);

    return () => {
      cancelled = true;

      if (intervalRef.current) clearTimeout(intervalRef.current);
      if (completionTimerRef.current) clearTimeout(completionTimerRef.current);
      reelTweenRef.current?.kill();
      reelTweenRef.current = null;

      intervalRef.current = null;
      completionTimerRef.current = null;
    };
  }, [isSpinning]);

  useEffect(() => {
    if (!isSpinning || reduceMotion) return;
    const names = namesRef.current.length ? namesRef.current : ['LUCKY DRAW'];
    const items = Array.from({ length: 12 }, (_, index) => names[index % names.length]);
    setReelItems(items);

    let frame = 0;
    frame = requestAnimationFrame(() => {
      const reel = reelRef.current;
      if (!reel) return;
      const row = 72;
      const distance = row * items.length;
      reelTweenRef.current?.kill();
      reelTweenRef.current = gsap.fromTo(reel, { y: 0 }, {
        y: -distance,
        duration: 0.72,
        ease: 'none',
        repeat: -1,
        modifiers: {
          y: gsap.utils.unitize((value: number) => gsap.utils.wrap(-distance, 0, value)),
        },
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [isSpinning, reduceMotion]);

  // Watchdog only completes a draw with a confirmed database record.
  useEffect(() => {
    if (!isSpinning || !targetRecord) return;

    const watchdog = setTimeout(() => {
      finishRef.current(targetRecord);
    }, 10000);

    return () => clearTimeout(watchdog);
  }, [isSpinning, targetRecord]);

  return (
    <div className="draw-stage mx-auto my-2">
      {isSpinning && !reduceMotion ? (
        <div className="draw-result relative z-10">
          <div className="draw-prize-icon" aria-hidden="true">
            <Gift className="h-5 w-5" />
          </div>
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#FFCD00]">
            {isDecelerating ? 'Settling' : 'Drawing'}
          </p>
          <div className="draw-reel">
            <div ref={reelRef}>
              {(reelItems.length > 0 ? reelItems : itemNames).map((name, index) => (
                <div key={`${name}-${index}`} className="draw-reel-row">
                  {name}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div key={`${displayItem}-${displayCode}`} className="draw-result draw-reveal relative z-10">
          <div className="draw-prize-icon" aria-hidden="true">
            <Gift className="h-5 w-5" />
          </div>
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-[#FFCD00]">
            Lucky Draw
          </p>
          <h3 className="mt-3 text-2xl font-medium leading-snug tracking-tight text-white sm:text-3xl">
            {displayItem}
          </h3>
          <p className="mt-2 text-sm tracking-[0.22em] text-[#FFCD00]">{displayCode}</p>
        </div>
      )}
    </div>
  );
};
