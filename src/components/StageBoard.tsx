import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { 
  Trophy, 
  Sparkles, 
  Maximize2, 
  Minimize2, 
  RotateCcw, 
  Crown, 
  CheckCircle2, 
  Flame, 
  X, 
  Play, 
  Ticket,
  User,
  Clock,
  Volume2,
  VolumeX,
  Edit3,
  Save,
  Check,
  RefreshCw,
  Users,
  Gift,
  Calendar
} from 'lucide-react';
import { LuckyDrawState, DrawRecord, TopPrizeConfig } from '../types/draw';
import { soundManager } from '../utils/audio';
import { adminFetch } from '../utils/adminFetch';

interface StageBoardProps {
  state: LuckyDrawState;
  onGoToDraw?: () => void;
  onRefreshState?: () => void;
  readOnly?: boolean;
  stagingAwardMode?: boolean;
  allowStageReset?: boolean;
}

// Vibrant gala theme colors for wheel segments
const SEGMENT_COLORS = [
  { bg: '#d97706', text: '#ffffff', accent: '#fef3c7', name: 'Imperial Gold' },     // #1
  { bg: '#e11d48', text: '#ffffff', accent: '#ffe4e6', name: 'Ruby Crimson' },     // #2
  { bg: '#059669', text: '#ffffff', accent: '#d1fae5', name: 'Emerald Green' },    // #3
  { bg: '#7c3aed', text: '#ffffff', accent: '#ede9fe', name: 'Royal Amethyst' },   // #4
  { bg: '#2563eb', text: '#ffffff', accent: '#dbeafe', name: 'Sapphire Blue' },     // #5
  { bg: '#ea580c', text: '#ffffff', accent: '#ffedd5', name: 'Sunset Amber' },      // #6
  { bg: '#db2777', text: '#ffffff', accent: '#fce7f3', name: 'Champagne Rose' },    // #7
  { bg: '#0891b2', text: '#ffffff', accent: '#cffafe', name: 'Cyan Jewel' },       // #8
  { bg: '#4f46e5', text: '#ffffff', accent: '#e0e7ff', name: 'Indigo Crown' },     // #9
  { bg: '#0d9488', text: '#ffffff', accent: '#ccfbf1', name: 'Teal Spark' },       // #10
];

const DEFAULT_CODES = [
  'TOP-WKRX',
  'TOP-PLMQ',
  'TOP-ZNHT',
  'TOP-VDSB',
  'TOP-JCYE',
  'TOP-TFKA',
  'TOP-GUPZ',
];

export const StageBoard: React.FC<StageBoardProps> = ({ state, onRefreshState, readOnly = false, stagingAwardMode = false, allowStageReset = false }) => {
  // 1. Determine total number of Top prizes from state.topPrizes or fallback to 7
  const totalTopCount = useMemo(() => {
    if (state.topPrizes && state.topPrizes.length > 0) {
      return state.topPrizes.length;
    }
    return 7;
  }, [state.topPrizes]);

  // 2. Fullscreen toggle
  const [isFullscreen, setIsFullscreen] = useState(false);
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
      }
    }
  };

  // 3. Audio mute local toggle
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
  };

  // Top Prize Secret Manifest (with secret realItemName) loaded securely via Admin-authorized endpoint
  const [manifest, setManifest] = useState<TopPrizeConfig[]>([]);

  const fetchManifest = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/top-prizes');
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.topPrizes)) {
          setManifest(json.topPrizes);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch top prizes manifest in StageBoard:', err);
    }
  }, []);

  useEffect(() => {
    fetchManifest();
  }, [fetchManifest]);

  useEffect(() => {
    if (state.topPrizes && state.topPrizes.length > 0) {
      fetchManifest();
    }
  }, [state.topPrizes?.length, fetchManifest]);

  // 4. Configured Top Codes (persisted or populated from server)
  const [topCodes, setTopCodes] = useState<string[]>(() => {
    if (stagingAwardMode) {
      return (state.topPrizes || []).map(tp => tp.code.toUpperCase());
    }
    if (state.topPrizes && state.topPrizes.length > 0) {
      return state.topPrizes.map(tp => tp.code.toUpperCase());
    }
    try {
      const saved = localStorage.getItem('stage_top_codes');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return DEFAULT_CODES;
  });

  // Sync topCodes whenever state.topPrizes changes or length differs
  useEffect(() => {
    if (state.topPrizes && state.topPrizes.length > 0) {
      const serverCodes = state.topPrizes.map(tp => tp.code.toUpperCase());
      setTopCodes(serverCodes);
    }
  }, [state.topPrizes]);

  useEffect(() => {
    if (stagingAwardMode) return;
    localStorage.setItem('stage_top_codes', JSON.stringify(topCodes));
  }, [topCodes, stagingAwardMode]);

  // Code input box state
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [bulkTextInput, setBulkTextInput] = useState('');
  const [editingCodes, setEditingCodes] = useState<string[]>(topCodes);

  useEffect(() => {
    setEditingCodes(topCodes);
  }, [topCodes]);

  // 5. Stage Awards State: which code won which rank
  // Rank N down to 1
  const [awardedRanks, setAwardedRanks] = useState<Record<number, { code: string; winnerName: string; winnerRecord?: DrawRecord }>>(() => {
    const initial: Record<number, { code: string; winnerName: string; winnerRecord?: DrawRecord }> = {};
    if (state.topPrizes) {
      state.topPrizes.forEach(tp => {
        if (tp.stageAwardedToCode) {
          const match = state.drawRecords.find(r => r.prizeCode.toUpperCase() === tp.stageAwardedToCode?.toUpperCase());
          initial[tp.rank] = {
            code: tp.stageAwardedToCode,
            winnerName: match?.employeeEmail || match?.employeeName || tp.stageAwardedToCode,
            winnerRecord: match,
          };
        }
      });
    }
    return initial;
  });

  // Sync server awarded winners if any
  useEffect(() => {
    if (state.topPrizes) {
      const nextMap: Record<number, { code: string; winnerName: string; winnerRecord?: DrawRecord }> = {};
      state.topPrizes.forEach(tp => {
        if (tp.stageAwardedToCode) {
          const match = state.drawRecords.find(r => r.prizeCode.toUpperCase() === tp.stageAwardedToCode?.toUpperCase());
          nextMap[tp.rank] = {
            code: tp.stageAwardedToCode,
            winnerName: match?.employeeEmail || match?.employeeName || tp.stageAwardedToCode,
            winnerRecord: match,
          };
        }
      });
      setAwardedRanks(nextMap);
    }
  }, [state.topPrizes, state.drawRecords]);

  // 6. Next Rank to Draw: Proceeds in REVERSE from totalTopCount down to 1!
  // e.g. for Top 7: 7 -> 6 -> 5 -> 4 -> 3 -> 2 -> 1
  const currentRankToDraw = useMemo<number | null>(() => {
    for (let r = totalTopCount; r >= 1; r--) {
      if (!awardedRanks[r]) {
        return r;
      }
    }
    return null; // All awarded
  }, [totalTopCount, awardedRanks]);

  // 7. Wheel Animation State
  const [isSpinning, setIsSpinning] = useState(false);
  const [rotationDegree, setRotationDegree] = useState(0);
  const [landedIndex, setLandedIndex] = useState<number | null>(null);

  // Winner Reveal Announcement Modal
  const [revealedWinnerInfo, setRevealedWinnerInfo] = useState<{
    rank: number;
    code: string;
    winnerName: string;
    record?: DrawRecord;
  } | null>(null);

  // Stage reset confirmation modal state
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  // Confetti trigger
  const triggerConfetti = () => {
    confetti({
      particleCount: 180,
      spread: 100,
      origin: { y: 0.6 },
      colors: ['#ffd700', '#f59e0b', '#ef4444', '#10b981', '#3b82f6', '#ec4899', '#ffffff'],
    });
  };

  // Find all unawarded codes (codes not yet won by any rank)
  const awardedCodeSet = useMemo(() => {
    const set = new Set<string>();
    Object.values(awardedRanks).forEach(a => set.add(a.code.toUpperCase()));
    return set;
  }, [awardedRanks]);

  // Staging: only codes actually drawn and recorded in Supabase-backed state
  // are eligible for Stage Award. Production behavior is unchanged.
  const eligibleStageCodes = useMemo(() => {
    const configuredCodes = new Set(
      (state.topPrizes || []).map(tp => tp.code.toUpperCase())
    );

    return new Set(
      state.drawRecords
        .map(record => record.prizeCode.toUpperCase())
        .filter(code => configuredCodes.has(code))
    );
  }, [state.topPrizes, state.drawRecords]);

  // Auto-fill codes from participants who drew Top prizes on the draw page
  const handleAutoFillFromWinners = () => {
    if (stagingAwardMode) return;
    const drawnTopRecords = state.drawRecords.filter(
      r => r.prizeItem.toUpperCase().startsWith('TOP') || r.prizeCode.toUpperCase().startsWith('TOP-')
    );

    if (drawnTopRecords.length === 0) {
      alert('No participants have drawn Top Prize codes yet. When participants draw on the Draw Page, their codes will automatically appear here.');
      return;
    }

    const drawnCodes = Array.from(new Set(drawnTopRecords.map(r => r.prizeCode.toUpperCase())));
    const merged = [...drawnCodes];
    while (merged.length < totalTopCount) {
      merged.push(`TOP-${String(merged.length + 1).padStart(2, '0')}`);
    }
    const finalSet = merged.slice(0, totalTopCount);
    setTopCodes(finalSet);
    setEditingCodes(finalSet);
  };

  // Save entered codes
  const handleSaveCodes = (e: React.FormEvent) => {
    e.preventDefault();
    if (stagingAwardMode) return;
    const cleaned = editingCodes.map((c, i) => c.trim().toUpperCase() || `TOP-${String(i + 1).padStart(2, '0')}`);
    setTopCodes(cleaned);
    setShowCodeBox(false);
  };

  // Apply bulk text into editing codes
  const handleApplyBulkText = () => {
    const tokens = bulkTextInput
      .split(/[\n,;]+/)
      .map(t => t.trim().toUpperCase())
      .filter(Boolean);

    if (tokens.length === 0) return;
    const next = [...editingCodes];
    for (let i = 0; i < totalTopCount; i++) {
      if (tokens[i]) {
        next[i] = tokens[i];
      }
    }
    setEditingCodes(next);
    setBulkTextInput('');
  };

  // Spin Fortune Wheel to select winner for currentRankToDraw (e.g. Prize 7, then 6...)
  const spinFortuneWheel = () => {
    if (readOnly || isSpinning || currentRankToDraw === null) return;

    if (stagingAwardMode) {
      const targetPrize = state.topPrizes?.find(tp => tp.rank === currentRankToDraw);
      if (!targetPrize?.realItemName?.trim()) {
        alert(`TOP Prize #${currentRankToDraw} has no actual prize name configured. Please configure it before spinning.`);
        return;
      }
    }

    // Available slice indices whose code is NOT yet awarded
    const availableIndices: number[] = [];
    topCodes.forEach((code, idx) => {
      if (
        !awardedCodeSet.has(code.toUpperCase()) &&
        (!stagingAwardMode || eligibleStageCodes.has(code.toUpperCase()))
      ) {
        availableIndices.push(idx);
      }
    });

    if (availableIndices.length === 0) {
      return;
    }

    // Pick a random index from available unawarded codes
    const randomPick = availableIndices[Math.floor(Math.random() * availableIndices.length)];
    const chosenCode = topCodes[randomPick];
    const targetRank = currentRankToDraw;

    setIsSpinning(true);
    setRevealedWinnerInfo(null);
    setLandedIndex(randomPick);

    // Calculate rotation:
    // Wheel has N segments (each segment angle = 360 / N).
    // The top pointer is at 12 o'clock (0 / 360 degrees).
    // Segment randomPick midpoint is at `(randomPick + 0.5) * segmentAngle`.
    // To bring this midpoint to 12 o'clock, targetAngle = `(360 - midpoint) % 360`.
    const segmentAngle = 360 / topCodes.length;
    const midpoint = (randomPick + 0.5) * segmentAngle;
    const targetDegAtTop = (360 - midpoint) % 360;

    // Add 6 full spins (2160 deg)
    const fullSpins = 6 * 360;
    const currentRotMod = rotationDegree % 360;
    const finalDegree = rotationDegree + (360 - currentRotMod) + fullSpins + targetDegAtTop;

    setRotationDegree(finalDegree);

    // Play ticking sounds that decelerate
    let tickCount = 0;
    let delay = 65;
    const playTicks = () => {
      if (tickCount > 40) return;
      soundManager.playTick(1 + (tickCount % 4) * 0.1);
      tickCount++;
      if (tickCount > 25) delay += 30;
      if (tickCount > 35) delay += 60;
      setTimeout(playTicks, delay);
    };
    playTicks();

    // Wheel animation duration: 5 seconds (5000ms)
    setTimeout(async () => {
      setIsSpinning(false);

      // Look up who holds this code in draw records
      const winnerRecord = state.drawRecords.find(
        r => r.prizeCode.toUpperCase() === chosenCode.toUpperCase()
      );
      let winnerName = winnerRecord?.employeeEmail || winnerRecord?.employeeName || chosenCode;

      // Staging only: never announce a winner before database confirmation.
      // Production retains the existing legacy behavior.
      if (stagingAwardMode) {
        try {
          const response = await adminFetch('/api/admin/record-stage-winner', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              rank: targetRank,
              stageAwardedToCode: chosenCode,
              stageAwardedToName: winnerName,
            }),
          });

          const result = await response.json().catch(() => null);

          if (
            !response.ok ||
            result?.success !== true ||
            result?.committed !== true ||
            result?.rank !== targetRank ||
            String(result?.winningCode || '').toUpperCase() !== chosenCode.toUpperCase() ||
            typeof result?.winnerName !== 'string' ||
            !result.winnerName.trim()
          ) {
            const uncertain =
              result?.outcomeUnknown === true ||
              result?.error === 'STAGE_AWARD_UNCONFIRMED' ||
              result?.committed === true;

            throw new Error(uncertain
              ? 'Stage Award outcome is uncertain. Check Supabase before retrying.'
              : 'Database rejected this stage award. Check the record before trying again.');
          }

          winnerName = result.winnerName.trim();

          // Update local UI only after a confirmed database commit.
          setAwardedRanks(prev => ({
            ...prev,
            [targetRank]: {
              code: chosenCode,
              winnerName,
              winnerRecord,
            },
          }));
        } catch (err) {
          console.error('Stage Award not confirmed:', err);
          setLandedIndex(null);
          setRevealedWinnerInfo(null);

          alert(
            'Stage Award NOT confirmed. No winner will be announced.\\n' +
            (err instanceof Error ? err.message : 'Check Supabase before retrying.')
          );

          if (onRefreshState) void onRefreshState();
          return;
        }
      } else {
      // Record award in local state
      setAwardedRanks(prev => ({
        ...prev,
        [targetRank]: {
          code: chosenCode,
          winnerName,
          winnerRecord,
        },
      }));

      // Persist to server
      try {
        await adminFetch('/api/admin/record-stage-winner', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            rank: targetRank,
            stageAwardedToCode: chosenCode,
            stageAwardedToName: winnerName,
          }),
        });
      } catch (err) {
        console.warn('Failed to persist stage winner:', err);
      }

      }

      // Show celebration reveal
      setRevealedWinnerInfo({
        rank: targetRank,
        code: chosenCode,
        winnerName,
        record: winnerRecord,
      });

      soundManager.playFanfare();
      triggerConfetti();

      if (onRefreshState) {
        onRefreshState();
      }
    }, 5100);
  };

  // Reset all stage wheel winners
  const handleOpenResetStage = () => {
    if (readOnly || !allowStageReset) return;
    setShowResetConfirmModal(true);
  };

  const handleConfirmResetStage = async () => {
    if (readOnly || !allowStageReset) return;
    setAwardedRanks({});
    setRevealedWinnerInfo(null);
    setLandedIndex(null);
    setShowResetConfirmModal(false);
    try {
      await adminFetch('/api/admin/reset-stage-winners', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      if (onRefreshState) onRefreshState();
    } catch (err) {
      console.warn('Failed to reset stage winners:', err);
    }
  };

  return (
    <div className="w-full min-h-[calc(100vh-5rem)] text-slate-100 px-3 sm:px-6 py-6 sm:py-8 flex flex-col justify-between relative overflow-hidden select-none">
      <header className="glass-panel relative z-10 flex flex-wrap items-center justify-between gap-4 px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-amber-600 via-yellow-400 to-amber-500 p-0.5 shadow-lg gold-border-glow">
            <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
              <Crown className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400 animate-pulse" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-300">
                GRAND STAGE LIVE
              </span>
              <span className="text-xs text-slate-400">• Top Prize Fortune Wheel</span>
            </div>
            <h1 className="font-serif-gala text-xl sm:text-3xl font-black text-white tracking-wide gold-gradient-text drop-shadow">
              LUCKY DRAW 2026 - TOP PRIZE DRAW
            </h1>
          </div>
        </div>

        {/* Quick Toolbar */}
        <div className="flex items-center gap-2">
          {/* Reset Stage */}
          <button
            onClick={handleOpenResetStage}
            disabled={readOnly || !allowStageReset}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-rose-400 text-xs font-semibold transition-colors cursor-pointer"
            title="Reset Stage Draws"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Audio toggle */}
          <button
            onClick={toggleMute}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-amber-400 transition-colors cursor-pointer"
            title={isMuted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          </button>

          {/* Fullscreen toggle */}
          <button
            onClick={toggleFullscreen}
            className="p-2 sm:px-3 sm:py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* STAGE MAIN ARENA: FULL-SCREEN CENTERED ROUND FORTUNE WHEEL */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center my-auto py-2 sm:py-4 w-full">
        <section className="w-full flex flex-col items-center justify-center">
          
          {/* Wheel Frame - Enlarged for Stage & Fullscreen display */}
          <div className="relative w-full max-w-[480px] sm:max-w-[560px] md:max-w-[660px] lg:max-w-[760px] xl:max-w-[820px] aspect-square flex items-center justify-center p-2 sm:p-4">
            
            {/* Top Indicator Arrow (Pointing Down at 12 o'clock) */}
            <div className="absolute top-0 sm:top-1 left-1/2 -translate-x-1/2 z-30 filter drop-shadow-[0_4px_16px_rgba(245,158,11,0.9)]">
              <div className="w-9 h-11 sm:w-10 sm:h-12 flex flex-col items-center">
                <div className="w-7 h-7 sm:w-8 sm:h-8 bg-gradient-to-b from-yellow-300 via-amber-400 to-amber-600 rounded-lg border-2 border-slate-950 shadow-md flex items-center justify-center">
                  <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-slate-950 fill-slate-950" />
                </div>
                <div className="w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[16px] border-t-amber-400 -mt-1 drop-shadow" />
              </div>
            </div>

            {/* Glowing Marquee Outer Ring with Bulbs */}
            <div className="absolute inset-2 sm:inset-4 rounded-full border-4 border-amber-500/80 p-2 sm:p-2.5 shadow-[0_0_60px_rgba(245,158,11,0.45)] bg-gradient-to-tr from-amber-950 via-slate-950 to-amber-950">
              
              <div className="relative w-full h-full rounded-full border-2 border-yellow-500/40">
                {/* Perimeter Light Bulbs */}
                {Array.from({ length: 28 }).map((_, i) => {
                  const angle = (i * 360) / 28;
                  const isBlinking = isSpinning ? (i % 2 === Math.floor(Date.now() / 200) % 2) : (i % 2 === 0);
                  return (
                    <div
                      key={i}
                      className="absolute w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full -translate-x-1/2 -translate-y-1/2 transition-all duration-150"
                      style={{
                        top: `${50 - 48.5 * Math.cos((angle * Math.PI) / 180)}%`,
                        left: `${50 + 48.5 * Math.sin((angle * Math.PI) / 180)}%`,
                        backgroundColor: isBlinking ? '#fbbf24' : '#78350f',
                        boxShadow: isBlinking ? '0 0 10px #fbbf24' : 'none',
                      }}
                    />
                  );
                })}

                {/* THE ROTATING WHEEL SVG */}
                <div 
                  className="w-full h-full rounded-full overflow-hidden transition-transform ease-out"
                  style={{
                    transform: `rotate(${rotationDegree}deg)`,
                    transitionDuration: isSpinning ? '5000ms' : '0ms',
                    transitionTimingFunction: 'cubic-bezier(0.12, 0.8, 0.15, 1)',
                  }}
                >
                  <svg viewBox="0 0 400 400" className="w-full h-full select-none">
                    {/* Dynamic Pie Slices for Top Codes */}
                    {topCodes.map((code, idx) => {
                      const count = topCodes.length;
                      const segmentAngle = 360 / count;
                      const startAngle = idx * segmentAngle;
                      const endAngle = startAngle + segmentAngle;

                      // Radius 195, Center 200, 200
                      const r = 195;
                      const cx = 200;
                      const cy = 200;

                      const radStart = ((startAngle - 90) * Math.PI) / 180;
                      const radEnd = ((endAngle - 90) * Math.PI) / 180;

                      const x1 = cx + r * Math.cos(radStart);
                      const y1 = cy + r * Math.sin(radStart);
                      const x2 = cx + r * Math.cos(radEnd);
                      const y2 = cy + r * Math.sin(radEnd);

                      const pathData = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z`;
                      const color = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
                      const midAngle = startAngle + segmentAngle / 2;
                      const isAwarded = awardedCodeSet.has(code.toUpperCase());

                      return (
                        <g key={idx} opacity={isAwarded ? 0.35 : 1}>
                          {/* Segment Path */}
                          <path
                            d={pathData}
                            fill={color.bg}
                            stroke="#f59e0b"
                            strokeWidth="2.5"
                          />

                          {/* Segment Prize Code Text (Only Top Prize Code Shown) */}
                          <g transform={`rotate(${midAngle - 90}, ${cx}, ${cy})`}>
                            {/* Prize Code label only */}
                            <text
                              x={cx + 125}
                              y={cy}
                              fill="#ffffff"
                              fontSize={count > 8 ? "12" : "15"}
                              fontWeight="900"
                              textAnchor="middle"
                              alignmentBaseline="central"
                              style={{ fontFamily: 'monospace', letterSpacing: '1px' }}
                            >
                              {code}
                            </text>
                          </g>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Central Golden Hub Cap */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-full bg-gradient-to-tr from-amber-700 via-yellow-400 to-amber-600 p-1.5 shadow-[0_0_35px_rgba(245,158,11,0.7)] flex items-center justify-center border-2 border-yellow-200">
                  <div className="w-full h-full rounded-full bg-slate-950 flex flex-col items-center justify-center text-center border border-amber-400/40 p-1">
                    <Trophy className="w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 text-amber-400" />
                    <span className="text-[10px] sm:text-xs font-black uppercase text-amber-300 tracking-wider mt-1">
                      TOP PRIZE
                    </span>
                  </div>
                </div>

              </div>
            </div>
          </div>

          {/* SPIN ACTION BUTTON */}
          <div className="mt-6 sm:mt-8 w-full max-w-md sm:max-w-lg flex flex-col items-center">
            <button
              onClick={spinFortuneWheel}
              disabled={readOnly || isSpinning || currentRankToDraw === null || (stagingAwardMode && !topCodes.some(code => eligibleStageCodes.has(code.toUpperCase()) && !awardedCodeSet.has(code.toUpperCase())))}
              className={`w-full py-4 sm:py-5 px-8 rounded-2xl font-black text-sm sm:text-base md:text-lg uppercase tracking-widest transition-all shadow-2xl flex items-center justify-center gap-3 cursor-pointer ${
                isSpinning
                  ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed scale-95'
                  : currentRankToDraw === null
                  ? 'bg-emerald-900/60 text-emerald-300 border border-emerald-500/40 cursor-default'
                  : 'bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-300 text-slate-950 gold-border-glow active:scale-95'
              }`}
            >
              {isSpinning ? (
                <>
                  <div className="w-5 h-5 border-3 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  <span>Spinning For TOP PRIZE #{currentRankToDraw}...</span>
                </>
              ) : currentRankToDraw !== null ? (
                <>
                  <Play className="w-5 h-5 fill-slate-950" />
                  <span>{stagingAwardMode ? `Award TOP PRIZE #${currentRankToDraw}` : `Spin For TOP PRIZE #${currentRankToDraw}`}</span>
                </>
              ) : (
                <>
                  <Check className="w-5 h-5 text-emerald-400" />
                  <span>All Top Prizes Awarded!</span>
                </>
              )}
            </button>
            {stagingAwardMode && (
              <p className="mt-3 text-center text-xs text-amber-200/90 max-w-md">
                This spin writes a stage award. This browser chooses the code. Server-side selection is still required before the event if the result must be auditable.
              </p>
            )}
          </div>
        </section>
      </main>

      {/* GRAND WINNER REVEAL POPUP MODAL (Widescreen Landscape Gala Layout for Laptop Projection) */}
      {revealedWinnerInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 lg:p-8 bg-black/90 backdrop-blur-md animate-in fade-in duration-300 overflow-y-auto">
          <div className="relative w-full max-w-2xl sm:max-w-3xl lg:max-w-4xl my-auto bg-gradient-to-b from-slate-900 via-[#070c18] to-amber-950/70 border-3 border-amber-400 rounded-3xl p-5 sm:p-8 lg:p-10 text-center shadow-[0_0_100px_rgba(245,158,11,0.5)] gold-border-glow overflow-hidden">
            
            {/* Background Ambient Glows */}
            <div className="absolute -top-28 left-1/4 w-[500px] h-[500px] bg-amber-500/20 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-28 right-1/4 w-[500px] h-[500px] bg-yellow-500/15 rounded-full blur-3xl pointer-events-none" />

            {/* Close button */}
            <button
              onClick={() => setRevealedWinnerInfo(null)}
              className="absolute top-4 right-4 sm:top-5 sm:right-5 p-2 sm:p-2.5 text-slate-400 hover:text-white rounded-full bg-slate-800/80 hover:bg-slate-700 transition-colors z-20 cursor-pointer"
              title="Close popup"
            >
              <X className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            {/* Header: Crown + Congratulation + Rank Banner */}
            <div className="flex flex-col items-center justify-center mb-4 sm:mb-6">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs sm:text-sm font-bold tracking-widest uppercase mb-2 shadow-md">
                <Crown className="w-4 h-4 text-amber-400 animate-bounce" />
                <span>GRAND STAGE AWARD REVEAL</span>
                <Crown className="w-4 h-4 text-amber-400 animate-bounce" />
              </div>

              {/* CONGRATULATIONS! Heading (Large, bold, safely contained within borders) */}
              <div className="w-full px-3 sm:px-6 flex justify-center items-center mb-2">
                <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-black font-serif-gala tracking-normal sm:tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-yellow-200 via-amber-300 to-yellow-400 uppercase drop-shadow-[0_4px_25px_rgba(245,158,11,0.6)] leading-tight max-w-full text-center">
                  CONGRATULATIONS!
                </h1>
              </div>

              {/* Rank Subheading */}
              <div className="inline-flex items-center gap-2 px-5 py-1.5 rounded-2xl bg-amber-500/20 border-2 border-amber-400/60 shadow-lg">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span className="text-base sm:text-xl font-extrabold text-amber-300 font-serif-gala tracking-wide">
                  {revealedWinnerInfo.rank === 1 ? 'TOP PRIZE #1 (GRAND PRIZE)' : `TOP PRIZE #${revealedWinnerInfo.rank}`}
                </span>
                <Sparkles className="w-4 h-4 text-amber-400" />
              </div>
            </div>

            {/* Ticket-style Result Box: Vertical Stack (Winning Prize Code on Top, Awarded Grand Prize on Bottom) */}
            <div className="bg-slate-950/80 border border-amber-500/30 rounded-2xl p-4 sm:p-6 mb-6 shadow-inner text-left">
              <div className="flex flex-col gap-4 sm:gap-5">
                
                {/* Upper Box: Winning Prize Code & Participant (Compact) */}
                <div className="p-4 sm:p-5 rounded-xl bg-slate-900/90 border border-amber-500/40 flex flex-col justify-center items-center text-center">
                  <span className="text-xs uppercase tracking-wider text-amber-400/90 font-bold flex items-center gap-1.5 mb-1.5">
                    <Ticket className="w-4 h-4 text-amber-400" />
                    <span>Winning Prize Code</span>
                  </span>
                  <div className="font-mono text-2xl sm:text-3xl lg:text-4xl font-black tracking-widest text-amber-300 drop-shadow-[0_0_20px_rgba(245,158,11,0.7)] select-all leading-tight mb-2">
                    {revealedWinnerInfo.code}
                  </div>
                  
                  {/* Awarded Participant info badge */}
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-950/80 border border-slate-800 text-xs sm:text-sm text-slate-300 font-mono">
                    <User className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-slate-400 font-sans text-xs">Awarded to:</span>
                    <span className="font-bold text-white">
                      {revealedWinnerInfo.record?.employeeEmail || revealedWinnerInfo.winnerName || 'Code Holder'}
                    </span>
                  </div>
                </div>

                {/* Lower Box: Awarded Grand Prize (Giant Box with Headline Text Larger than Congratulations) */}
                <div className="p-6 sm:p-10 lg:p-12 rounded-2xl bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border-2 border-amber-400/70 shadow-[0_0_40px_rgba(245,158,11,0.35)] flex flex-col justify-center items-center text-center min-h-[190px] sm:min-h-[240px]">
                  <span className="text-xs sm:text-sm uppercase tracking-widest text-amber-400 font-bold flex items-center gap-2 mb-3 sm:mb-4">
                    <Gift className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
                    <span>Awarded Grand Prize</span>
                  </span>
                  
                  {/* Giant Prize Name */}
                  <div className="font-serif-gala text-3xl sm:text-5xl md:text-6xl lg:text-7xl xl:text-8xl font-black text-white drop-shadow-[0_4px_35px_rgba(255,255,255,0.6)] leading-tight break-words text-center tracking-tight">
                    {manifest.find(tp => Number(tp.rank) === Number(revealedWinnerInfo.rank))?.realItemName ||
                     state.topPrizes?.find(tp => Number(tp.rank) === Number(revealedWinnerInfo.rank))?.realItemName ||
                     `Top Prize #${revealedWinnerInfo.rank}`}
                  </div>
                </div>
              </div>

              {/* Timestamp & Verification */}
              <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>{revealedWinnerInfo.record?.formattedTime || new Date().toLocaleString()}</span>
                </span>
                <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Verified & Recorded</span>
                </span>
              </div>
            </div>

            {/* Dismiss Button */}
            <div className="max-w-md mx-auto pt-1 sm:pt-2">
              <button
                onClick={() => setRevealedWinnerInfo(null)}
                className="w-full py-3.5 sm:py-4 px-8 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-sm sm:text-base tracking-widest uppercase shadow-xl hover:shadow-amber-500/40 transition-all active:scale-95 cursor-pointer"
              >
                Continue Ceremony
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ENTER TOP CODES MODAL / BOX */}
      {showCodeBox && !stagingAwardMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="relative w-full max-w-lg bg-slate-900 border-2 border-amber-500/50 rounded-3xl p-6 text-left shadow-2xl gold-border-glow">
            
            {/* Header */}
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-amber-400" />
                <h3 className="font-serif-gala text-lg font-bold text-white">
                  Enter Top {totalTopCount} Prize Codes
                </h3>
              </div>
              <button
                onClick={() => setShowCodeBox(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-3">
              Enter the exact Top Prize codes for the Fortune Wheel. When spun, the wheel selects one of these codes and awards the rank (starting from Prize {totalTopCount} down to Prize 1).
            </p>

            {/* Auto-load from drawn winners button */}
            <div className="mb-4 flex items-center justify-between gap-2 p-3 rounded-2xl bg-slate-950 border border-slate-800">
              <div className="text-xs text-slate-300">
                <span className="font-semibold block text-white">Auto-fill drawn codes?</span>
                <span className="text-[11px] text-slate-400">Load codes from participants who already won Top tickets</span>
              </div>
              <button
                type="button"
                onClick={handleAutoFillFromWinners}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-slate-950" />
                <span>Auto-Fill</span>
              </button>
            </div>

            {/* Bulk Paste Box */}
            <div className="mb-4 p-3 rounded-2xl bg-slate-950 border border-slate-800">
              <label className="block text-[11px] font-bold uppercase text-slate-400 mb-1">
                Quick Paste ({totalTopCount} Codes separated by comma or new lines)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. TOP-01, TOP-02, TOP-03..."
                  value={bulkTextInput ?? ''}
                  onChange={(e) => setBulkTextInput(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={handleApplyBulkText}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-xs cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>

            {/* Individual Code Inputs */}
            <form onSubmit={handleSaveCodes} className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
              {editingCodes.map((codeVal, idx) => {
                const rank = idx + 1;
                const matchWinner = state.drawRecords.find(
                  r => r.prizeCode.toUpperCase() === codeVal.trim().toUpperCase()
                );

                return (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0 border border-amber-500/30">
                      #{rank}
                    </span>
                    <div className="flex-1">
                      <input
                        type="text"
                        value={codeVal ?? ''}
                        onChange={(e) => {
                          const next = [...editingCodes];
                          next[idx] = e.target.value.toUpperCase();
                          setEditingCodes(next);
                        }}
                        placeholder={`Top #${rank} Code`}
                        className="w-full px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-amber-400"
                        required
                      />
                    </div>
                    <span className="text-[11px] text-slate-400 truncate max-w-[130px] shrink-0 font-medium">
                      {matchWinner ? (
                        <span className="text-emerald-400">✓ Drawn by winner</span>
                      ) : (
                        <span className="text-slate-500">In Pool</span>
                      )}
                    </span>
                  </div>
                );
              })}

              <div className="pt-3 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCodeBox(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow cursor-pointer"
                >
                  Save Codes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STAGE RESET CONFIRMATION MODAL */}
      {showResetConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-md bg-slate-900 border-2 border-amber-500/50 rounded-3xl p-6 text-center shadow-2xl gold-border-glow">
            <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center">
              <RotateCcw className="w-6 h-6" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2 font-serif-gala">
              Reset Fortune Wheel?
            </h3>
            <p className="text-xs text-slate-300 mb-6">
              This will clear all current Stage Fortune Wheel awards, allowing you to spin the wheel again from Prize #{totalTopCount} down to Grand Prize #1.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmResetStage}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Yes, Reset Wheel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="relative z-10 pt-4 border-t border-slate-900 text-center text-xs text-slate-500">
        <span>LUCKY DRAW 2026 • Grand Stage Fortune Wheel Live Display</span>
      </footer>
    </div>
  );
};
