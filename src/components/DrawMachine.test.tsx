// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import React from 'react';
import { DrawMachine } from './DrawMachine';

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

const record = {
  id: 'test-record-001',
  employeeEmail: 'test@example.com',
  employeeName: 'Test Employee',
  prizeItem: 'TEST PRIZE',
  prizeCode: 'TEST-001',
  drawTime: '2026-11-03T00:00:00.000Z',
} as any;

describe('DrawMachine animation safety', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('finishes once after a confirmed record arrives', async () => {
    const onSpinComplete = vi.fn();

    const props = {
      isSpinning: true,
      onSpinComplete,
      targetRecord: null,
      samplePrizes: [],
      remainingCount: 0,
    };

    const view = render(<DrawMachine {...props} />);

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });

    view.rerender(
      <DrawMachine {...props} targetRecord={record} />
    );

    await act(async () => {
      vi.advanceTimersByTime(15000);
    });

    expect(onSpinComplete).toHaveBeenCalledTimes(1);
    expect(onSpinComplete).toHaveBeenCalledWith(record);
  });

  it('never invents a winner without a confirmed record', async () => {
    const onSpinComplete = vi.fn();

    render(
      <DrawMachine
        isSpinning={true}
        onSpinComplete={onSpinComplete}
        targetRecord={null}
        samplePrizes={[]}
        remainingCount={0}
      />
    );

    await act(async () => {
      vi.advanceTimersByTime(20000);
    });

    expect(onSpinComplete).not.toHaveBeenCalled();
  });

  it('does not complete after unmounting', async () => {
    const onSpinComplete = vi.fn();

    const view = render(
      <DrawMachine
        isSpinning={true}
        onSpinComplete={onSpinComplete}
        targetRecord={record}
        samplePrizes={[]}
        remainingCount={0}
      />
    );

    view.unmount();

    await act(async () => {
      vi.advanceTimersByTime(20000);
    });

    expect(onSpinComplete).not.toHaveBeenCalled();
  });
});
