// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render, screen, fireEvent, waitFor, cleanup, within
} from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  adminFetch: vi.fn(),
}));

vi.mock('../utils/adminFetch', () => ({
  adminFetch: mocks.adminFetch,
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'test-admin', email: 'boss@company.com' },
  }),
}));

vi.mock('../supabase', () => ({
  supabase: {
    channel: () => ({
      on() { return this; },
      subscribe() { return this; },
    }),
    removeChannel: vi.fn(),
  },
}));

import { UserManagement } from './UserManagement';

const users = [
  {
    email: 'boss@company.com',
    role: 'admin',
    status: 'active',
    employeeCategory: 'regular',
  },
  {
    email: 'staff@company.com',
    role: 'employee',
    status: 'active',
    employeeCategory: 'regular',
  },
];

function mockApi(roleSuccess = true) {
  mocks.adminFetch.mockImplementation(async (url: string) => {
    if (url === '/api/auth/users') {
      return {
        ok: true,
        json: async () => ({ success: true, data: users }),
      };
    }

    if (url === '/api/auth/users/update-role') {
      return {
        ok: roleSuccess,
        json: async () => ({
          success: roleSuccess,
          message: roleSuccess ? undefined : 'ROLE_CHANGE_DENIED',
        }),
      };
    }

    throw new Error(`Unexpected API: ${url}`);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('UserManagement Staging role and status', () => {
  it('allows undrawn employee promotion after backend success', async () => {
    mockApi(true);

    render(<UserManagement stagingSafeMode drawnEmails={[]} />);

    const row = await screen.findByText('staff@company.com');
    const staffRow = row.closest('tr')!;

    fireEvent.click(
      within(staffRow).getByRole('button', { name: /Set as Admin/i })
    );

    await waitFor(() => {
      expect(mocks.adminFetch).toHaveBeenCalledWith(
        '/api/auth/users/update-role',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            email: 'staff@company.com',
            role: 'admin',
          }),
        })
      );

      expect(within(staffRow).getByText('Admin')).toBeTruthy();
    });
  });

  it('does not promote employee when backend rejects the change', async () => {
    mockApi(false);

    render(<UserManagement stagingSafeMode drawnEmails={[]} />);

    const row = await screen.findByText('staff@company.com');
    const staffRow = row.closest('tr')!;

    fireEvent.click(
      within(staffRow).getByRole('button', { name: /Set as Admin/i })
    );

    expect(await screen.findByText('ROLE_CHANGE_DENIED')).toBeTruthy();

    expect(
      within(staffRow).getByRole('button', { name: /Set as Admin/i })
    ).toBeTruthy();
  });

  it('displays drawn and blocks role changes after a draw', async () => {
    mockApi(true);

    render(
      <UserManagement
        stagingSafeMode
        drawnEmails={['STAFF@COMPANY.COM']}
      />
    );

    const row = await screen.findByText('staff@company.com');
    const staffRow = row.closest('tr')!;

    expect(within(staffRow).getByText('drawn')).toBeTruthy();

    const button = within(staffRow).getByRole('button', {
      name: /Set as Admin/i,
    }) as HTMLButtonElement;

    expect(button.disabled).toBe(true);

    expect(
      mocks.adminFetch.mock.calls.some(
        call => call[0] === '/api/auth/users/update-role'
      )
    ).toBe(false);
  });

  it('prevents downgrading the only administrator', async () => {
    mockApi(true);

    render(<UserManagement stagingSafeMode drawnEmails={[]} />);

    const row = await screen.findByText('boss@company.com');
    const adminRow = row.closest('tr')!;

    const button = within(adminRow).getByRole('button', {
      name: /Set as Participant/i,
    }) as HTMLButtonElement;

    expect(button.disabled).toBe(true);
  });
});
