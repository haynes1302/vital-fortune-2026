// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('./contexts/AuthContext', () => ({
  useAuth: () => ({
    login: vi.fn(),
    signup: vi.fn(),
    authLoading: false,
    authError: null,
  }),
}));

describe('Activation input boundaries', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const cases = [
    { code: '12345', password: 'Password8', shouldSubmit: false },
    { code: '123456', password: '1234567', shouldSubmit: false },
    { code: '123456', password: '12345678', shouldSubmit: true },
    { code: '123456', password: '123456789012', shouldSubmit: true },
    { code: '123456', password: '1234567890123', shouldSubmit: false },
    { code: '1234567', password: 'Password8', shouldSubmit: true },
  ];

  for (const testCase of cases) {
    it(`code length ${testCase.code.length}, password length ${testCase.password.length}`, async () => {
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
        { target: { value: 'boundary-test@company.com' } }
      );

      fireEvent.change(
        screen.getByPlaceholderText('Enter your Setup Code'),
        { target: { value: testCase.code } }
      );

      fireEvent.change(
        screen.getByPlaceholderText('Enter your password'),
        { target: { value: testCase.password } }
      );

      fireEvent.click(
        screen.getByRole('button', { name: /Activate Account/i })
      );

      if (testCase.shouldSubmit) {
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][0]).toBe(
          '/api/auth/activate-account'
        );
        expect(
          JSON.parse(fetchMock.mock.calls[0][1].body).setupCode
        ).toBe(testCase.code.slice(0, 6));
      } else {
        expect(fetchMock).not.toHaveBeenCalled();
      }
    });
  }
});
