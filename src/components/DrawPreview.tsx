import { useState } from 'react';
import { DrawMachine } from './DrawMachine';
import { DrawRecord, PrizeUnit } from '../types/draw';

export function DrawPreview({ prizes }: { prizes: PrizeUnit[] }) {
  const [spinning, setSpinning] = useState(false);
  const [record, setRecord] = useState<DrawRecord | null>(null);

  const play = () => {
    if (spinning) return;
    setRecord(null);
    setSpinning(true);
    const names = Array.from(new Set(prizes.map(prize => prize.item))).filter(Boolean);
    const item = names[Math.floor(Math.random() * names.length)] || 'Sample Prize';
    window.setTimeout(() => {
      setRecord({
        id: 'preview',
        employeeName: 'Preview',
        employeeEmail: 'preview@local',
        prizeItem: item,
        prizeCode: 'PREVIEW',
        drawTime: new Date().toISOString(),
        formattedTime: 'Preview only',
      });
    }, 900);
  };

  return (
    <div className="glass-panel p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-medium text-white">Draw animation preview</h3>
          <p className="mt-1 text-sm text-slate-400">Plays the same reel a participant sees. No prize is awarded and nothing is saved.</p>
        </div>
        <button
          type="button"
          onClick={play}
          disabled={spinning}
          className="action-btn brand-gradient disabled:cursor-not-allowed disabled:opacity-50"
        >
          {spinning ? 'Playing' : 'Play preview'}
        </button>
      </div>
      <DrawMachine
        isSpinning={spinning}
        onSpinComplete={() => setSpinning(false)}
        targetRecord={record}
        samplePrizes={prizes}
        remainingCount={0}
      />
    </div>
  );
}
