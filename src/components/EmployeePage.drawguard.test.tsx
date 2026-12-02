// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EmployeePage } from './EmployeePage';
import type { LuckyDrawState } from '../types/draw';

vi.mock('../utils/audio', () => ({
  soundManager: {
    playNotice: vi.fn(),
    playTension: vi.fn(),
    playTick: vi.fn(),
    playFanfare: vi.fn(),
  },
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'employee-1', email: 'person@company.com' },
  }),
}));

const readyState: LuckyDrawState = {
  eventName: 'Lucky Draw 2026',
  prizes: [],
  availableUnitIds: [],
  drawRecords: [],
  isEnded: false,
  lastUpdated: '2026-11-28T00:00:00.000Z',
  canAttemptDraw: true,
  participantStateLoaded: true,
};

describe('Employee draw request guard', () => {
  afterEach(() => {
    cleanup();
  });

  it('sends one draw request when Spin is clicked twice', async () => {
    let resolveDraw: (value: { success: boolean }) => void = () => {};
    const onPerformDraw = vi.fn(() => new Promise<{ success: boolean }>(resolve => {
      resolveDraw = resolve;
    }));

    render(
      <EmployeePage
        state={readyState}
        stateConfirmed
        onPerformDraw={onPerformDraw}
        onOpenCelebration={vi.fn()}
        canDraw
      />
    );

    const button = screen.getByRole('button', { name: /spin now/i });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(onPerformDraw).toHaveBeenCalledTimes(1);
    resolveDraw({ success: true });
  });

  it('keeps Spin locked after an unconfirmed draw and does not show the event as ended', async () => {
    const onPerformDraw = vi.fn(async () => ({
      success: false,
      error: 'NETWORK_UNCONFIRMED',
      message: 'The draw result is unconfirmed. Spin stays locked until a confirmed status check shows you have not drawn.',
    }));

    render(
      <EmployeePage
        state={{ ...readyState, isEnded: false }}
        stateConfirmed
        stateNotice="Status refresh failed. Showing the last confirmed result."
        onPerformDraw={onPerformDraw}
        onOpenCelebration={vi.fn()}
        canDraw
      />
    );

    expect(screen.queryByText(/Lucky Draw Has Ended/i)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /spin now/i }));

    const locked = await screen.findByRole('button', { name: /spin now/i });
    expect(locked).toHaveProperty('disabled', true);
    expect(onPerformDraw).toHaveBeenCalledTimes(1);
    fireEvent.click(locked);
    expect(onPerformDraw).toHaveBeenCalledTimes(1);
  });

  it('shows a retry notice instead of an ended draw when status was never confirmed', () => {
    render(
      <EmployeePage
        state={{ ...readyState, isEnded: false, canAttemptDraw: false }}
        stateConfirmed={false}
        stateNotice="Lucky draw status could not be confirmed. Retry before drawing."
        onPerformDraw={vi.fn()}
        onOpenCelebration={vi.fn()}
        onRefreshState={vi.fn()}
        canDraw
      />
    );

    expect(screen.getByText(/could not be confirmed/i)).toBeTruthy();
    expect(screen.queryByText(/Lucky Draw Has Ended/i)).toBeNull();
    expect(screen.queryByText(/Draw Unavailable/i)).toBeNull();
    expect(screen.getByRole('button', { name: /spin now/i })).toHaveProperty('disabled', true);
  });
});
