// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  render, screen, fireEvent, waitFor, cleanup
} from '@testing-library/react';

vi.mock('./contexts/AuthContext', () => ({
  useAuth: () => ({
    login: vi.fn(),
    signup: vi.fn(),
    authLoading: false,
    authError: null,
  }),
}));

describe('J06 Activation Rate Limit Safety', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('shows HTTP 429 warning without automatic retry', async () => {
    vi.stubEnv('VITE_STAGING_INTEGRATION', '1');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({
        success: false,
        error: 'TOO_MANY_ACTIVATION_REQUESTS',
      }),
    });

    vi.stubGlobal('fetch', fetchMock);

    const { LoginPage } = await import('./components/LoginPage');

    render(<LoginPage eventName="Lucky Draw 2026" />);

    fireEvent.click(
      screen.getByRole('button', { name: /Set up password/i })
    );

    fireEvent.change(
      screen.getByPlaceholderText('name@company.com'),
      { target: { value: 'j06-test@company.com' } }
    );

    fireEvent.change(
      screen.getByPlaceholderText('Enter your Setup Code'),
      { target: { value: '123456' } }
    );

    fireEvent.change(
      screen.getByPlaceholderText('Enter your password'),
      { target: { value: 'TestPass12!' } }
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Activate Account/i })
    );

    expect(
      await screen.findByText(
        /Too many activation attempts. Please wait 15 minutes/i
      )
    ).toBeTruthy();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/auth/activate-account'
    );
  });
  it('shows connection failure warning without automatic retry', async () => {
    vi.stubEnv('VITE_STAGING_INTEGRATION', '1');

    const fetchMock = vi.fn().mockRejectedValue(
      new TypeError('Failed to fetch')
    );

    vi.stubGlobal('fetch', fetchMock);

    const { LoginPage } = await import('./components/LoginPage');

    render(<LoginPage eventName="Lucky Draw 2026" />);

    fireEvent.click(
      screen.getByRole('button', { name: /Set up password/i })
    );

    fireEvent.change(
      screen.getByPlaceholderText('name@company.com'),
      { target: { value: 'j06-test@company.com' } }
    );

    fireEvent.change(
      screen.getByPlaceholderText('Enter your Setup Code'),
      { target: { value: '123456' } }
    );

    fireEvent.change(
      screen.getByPlaceholderText('Enter your password'),
      { target: { value: 'TestPass12!' } }
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Activate Account/i })
    );

    expect(
      await screen.findByText(
        /Unable to confirm activation. Please contact Admin before retrying/i
      )
    ).toBeTruthy();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Activate Account/i })
      ).not.toHaveProperty('disabled', true);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('shows HTTP 503 activation unavailable warning without automatic retry', async () => {
    vi.stubEnv('VITE_STAGING_INTEGRATION', '1');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({
        success: false,
        error: 'ACTIVATION_NOT_READY',
      }),
    });

    vi.stubGlobal('fetch', fetchMock);

    const { LoginPage } = await import('./components/LoginPage');

    render(<LoginPage eventName="Lucky Draw 2026" />);

    fireEvent.click(
      screen.getByRole('button', { name: /Set up password/i })
    );

    fireEvent.change(
      screen.getByPlaceholderText('name@company.com'),
      { target: { value: 'j06-test@company.com' } }
    );

    fireEvent.change(
      screen.getByPlaceholderText('Enter your Setup Code'),
      { target: { value: '123456' } }
    );

    fireEvent.change(
      screen.getByPlaceholderText('Enter your password'),
      { target: { value: 'TestPass12!' } }
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Activate Account/i })
    );

    expect(
      await screen.findByText(
        /Account activation is not available yet. Please contact Admin/i
      )
    ).toBeTruthy();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/auth/activate-account'
    );
  });
});
