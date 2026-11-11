import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { DrawMachine } from './DrawMachine';
import { CelebrationModal } from './CelebrationModal';
import type { DrawRecord } from '../types/draw';

vi.mock('../utils/audio', () => ({
  soundManager: {
    playTension: vi.fn(),
    playTick: vi.fn(),
    playFanfare: vi.fn(),
  },
}));

vi.mock('canvas-confetti', () => ({
  default: vi.fn(),
}));

const record: DrawRecord = {
  id: 'mock-draw-001',
  employeeName: 'Test Employee',
  employeeEmail: 'test@example.com',
  prizeItem: 'TEST GRAND PRIZE',
  prizeCode: 'TEST-001',
  drawTime: '2026-11-03T00:00:00.000Z',
  formattedTime: '3 Nov 2026, 12:00 AM',
};

function TestHarness() {
  const [winner, setWinner] = useState<DrawRecord | null>(null);
  const [spinning, setSpinning] = useState(true);

  return (
    <>
      <DrawMachine
        isSpinning={spinning}
        onSpinComplete={(result) => {
          setSpinning(false);
          setWinner(result);
        }}
        targetRecord={record}
        samplePrizes={[]}
        remainingCount={0}
      />
      {winner && (
        <CelebrationModal
          record={winner}
          eventName="Vital Fortune Test"
          onClose={() => setWinner(null)}
        />
      )}
    </>
  );
}

describe('DrawMachine and CelebrationModal integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('opens celebration with the confirmed prize', async () => {
    render(<TestHarness />);

    await act(async () => {
      vi.advanceTimersByTime(15000);
    });

    expect(screen.getByText('CONGRATULATIONS!')).toBeTruthy();
    expect(screen.getAllByText('TEST-001')).toHaveLength(2);
    expect(screen.getAllByText('TEST GRAND PRIZE')).toHaveLength(2);
  });
});


