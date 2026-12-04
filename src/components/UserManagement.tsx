import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Users, 
  UserPlus, 
  ShieldCheck, 
  Trash2, 
  Search, 
  AlertCircle, 
  CheckCircle2, 
  Lock, 
  Mail, 
  UserCheck, 
  RefreshCw,
  Info,
  Tag,
  Sparkles,
  Plane,
  Upload,
  Download,
  KeyRound,
} from 'lucide-react';
import { supabase } from '../supabase';
import { AuthorizedUser, UserRole, EmployeeCategory } from '../types/auth';
import { useAuth } from '../contexts/AuthContext';
import { adminFetch } from '../utils/adminFetch';
import { downloadUserImportTemplate, exportAuthorizedUsers, parseAuthorizedUsersFile, type ImportedUserRow } from '../utils/userImport';

const ISSUED_SETUP_CODES_KEY = 'vf-issued-setup-codes';

function readIssuedSetupCodes(): Record<string, string> {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(ISSUED_SETUP_CODES_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

function rememberIssuedSetupCode(email: string, code: string) {
  const codes = readIssuedSetupCodes();
  codes[email.trim().toLowerCase()] = code;
  sessionStorage.setItem(ISSUED_SETUP_CODES_KEY, JSON.stringify(codes));
}

function shownSetupCode(email: string, fromServer?: string) {
  if (typeof fromServer === 'string' && /^[0-9]{6}$/.test(fromServer)) return fromServer;
  const saved = readIssuedSetupCodes()[email.trim().toLowerCase()];
  return typeof saved === 'string' && /^[0-9]{6}$/.test(saved) ? saved : undefined;
}

function generateResetPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

export const UserManagement: React.FC<{ stagingSafeMode?: boolean; drawnEmails?: Array<string | null | undefined> }> = ({
  stagingSafeMode = false,
  drawnEmails = [],
}) => {
  const { user: currentAuthUser } = useAuth();
  const [users, setUsers] = useState<
    (AuthorizedUser & {
      setupCodeStatus?: 'not_created' | 'valid' | 'expired' | 'used';
      setupCode?: string;
      setupPassword?: string;
    })[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Add User Form
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('employee');
  const [newCategory, setNewCategory] = useState<EmployeeCategory>('regular');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [schemaCacheNotice, setSchemaCacheNotice] = useState<string | null>(null);
  const [setupCodeEmail, setSetupCodeEmail] = useState<string | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [setupCodeLoading, setSetupCodeLoading] = useState(false);
  const [resetPasswordEmail, setResetPasswordEmail] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetPasswordGenerated, setResetPasswordGenerated] = useState(false);
  const [resetPasswordLoading, setResetPasswordLoading] = useState(false);
  const [importedUsers, setImportedUsers] = useState<ImportedUserRow[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importNotice, setImportNotice] = useState('');
  const [userDragOver, setUserDragOver] = useState(false);
  const userFileRef = React.useRef<HTMLInputElement>(null);


  // Load authorized users dynamically from Supabase and server
  const loadUsers = useCallback(async () => {
    try {
      if (stagingSafeMode) {
        const res = await adminFetch('/api/auth/users');
        const json = await res.json().catch(() => null);

        if (!res.ok || json?.success !== true || !Array.isArray(json.data)) {
          throw new Error(
            json?.message || json?.error || 'Failed to load Staging users.'
          );
        }

        setUsers(json.data.map((d: any) => ({
          email: String(d.email),
          role: d.role === 'admin' ? 'admin' : 'employee',
          employeeCategory: d.employeeCategory || 'regular',
          passwordSetupCompleted: d.passwordSetupCompleted,
          setupCodeStatus: d.setupCodeStatus,
          setupCode: shownSetupCode(String(d.email), d.setupCode),
          setupPassword: typeof d.setupPassword === 'string' ? d.setupPassword : undefined,
          status: d.status || 'active',
          addedAt: d.addedAt,
          updatedAt: d.updatedAt,
        })));

        setSchemaCacheNotice(null);
        return;
      }
      // 1. Fetch from server backend
      let serverUsers: AuthorizedUser[] = [];
      try {
        const res = await fetch('/api/auth/users');
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            serverUsers = json.data.map((d: { email: string; role: string; employeeCategory?: string; status?: string; addedAt?: string; updatedAt?: string }) => ({
              email: d.email,
              role: (d.role === 'admin' ? 'admin' : 'employee') as UserRole,
              employeeCategory: (d.employeeCategory || 'regular') as EmployeeCategory,
              status: d.status || 'active',
              addedAt: d.addedAt,
              updatedAt: d.updatedAt,
            }));
          }
        }
      } catch {
        // Continue to Supabase attempt
      }

      // 2. Fetch from Supabase
      try {
        const { data, error } = await supabase
          .from('authorized_users')
          .select('*')
          .order('created_at', { ascending: false });

        if (error) {
          if (
            error.code === 'PGRST205' || 
            error.code === '42P01' || 
            error.message?.includes('schema cache') ||
            error.message?.includes('relation "public.authorized_users" does not exist')
          ) {
            setSchemaCacheNotice(
              'Supabase table "authorized_users" is pending creation. Run the SQL script in your Supabase SQL Editor to link database persistence. Local persistence is active.'
            );
          }
        } else if (data && data.length > 0) {
          setSchemaCacheNotice(null);
          const supabaseUsers: AuthorizedUser[] = data.map((d) => ({
            email: d.email,
            role: (d.role === 'admin' ? 'admin' : 'employee') as UserRole,
            employeeCategory: (d.employee_category || 'regular') as EmployeeCategory,
            status: d.status || 'active',
            addedAt: d.created_at,
            updatedAt: d.updated_at,
          }));

          // Merge server users and Supabase users without duplicates
          const emailMap = new Map<string, AuthorizedUser>();
          supabaseUsers.forEach(u => emailMap.set(u.email.toLowerCase(), u));
          serverUsers.forEach(u => {
            if (!emailMap.has(u.email.toLowerCase())) {
              emailMap.set(u.email.toLowerCase(), u);
            }
          });
          serverUsers = Array.from(emailMap.values());
        }
      } catch (err) {
        console.warn('Supabase fetch notice:', err);
      }

      setUsers(serverUsers);
    } catch (err) {
      console.error('Error fetching authorized users:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();

    // Supabase Realtime channel
    const channel = supabase
      .channel('authorized_users_changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'authorized_users' },
        () => {
          loadUsers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadUsers]);

  // Filtered users for search
  const filteredUsers = useMemo(() => {
    if (!searchQuery.trim()) return users;
    const q = searchQuery.toLowerCase();
    return users.filter(
      u =>
        u.email.toLowerCase().includes(q) ||
        u.role.includes(q) ||
        (u.employeeCategory && u.employeeCategory.includes(q))
    );
  }, [users, searchQuery]);

  // Count total admins to protect against accidental lockout of the last admin
  const totalAdmins = useMemo(() => {
    return users.filter(u => u.role === 'admin').length;
  }, [users]);
  const participantCount = users.length - totalAdmins;

  // Handle Add Authorized User
  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const emailTrimmed = newEmail.toLowerCase().trim();
    if (!emailTrimmed || !emailTrimmed.includes('@') || !emailTrimmed.includes('.')) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (stagingSafeMode && newRole !== 'employee') {
      setFormError('Staging currently allows adding Employee accounts only.');
      return;
    }

    // Check if user already exists in current list
    const existing = users.find(u => u.email.toLowerCase() === emailTrimmed);
    if (existing) {
      setFormError(`User "${emailTrimmed}" is already authorized with role "${existing.role}". You can change their category or role in the table below.`);
      return;
    }

    setActionLoading(true);

    // 1. Save via backend with verified admin JWT
    try {
      const res = await adminFetch('/api/auth/users/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          email: emailTrimmed, 
          role: newRole, 
          employeeCategory: newCategory 
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || data.error || 'Failed to authorize user.');
        setActionLoading(false);
        return;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      setActionLoading(false);
      return;
    }

    if (stagingSafeMode) {
      // The Admin RPC has already written to Supabase.
      // Never perform a second client-side insert.
      try {
        const verifyRes = await adminFetch('/api/auth/users');
        const verifyData = await verifyRes.json().catch(() => null);

        if (
          !verifyRes.ok ||
          verifyData?.success !== true ||
          !Array.isArray(verifyData.data)
        ) {
          throw new Error('Unable to verify the new authorization.');
        }

        const verified = verifyData.data.find(
          (u: any) =>
            String(u.email || '').toLowerCase() === emailTrimmed &&
            u.role === 'employee' &&
            u.employeeCategory === newCategory &&
            u.status === 'active'
        );

        if (!verified) {
          throw new Error('New employee not found in verified user list.');
        }

        setUsers(verifyData.data.map((d: any) => ({
          email: String(d.email),
          role: d.role === 'admin' ? 'admin' : 'employee',
          employeeCategory: d.employeeCategory || 'regular',
          passwordSetupCompleted: d.passwordSetupCompleted,
          setupCodeStatus: d.setupCodeStatus,
          setupCode: shownSetupCode(String(d.email), d.setupCode),
          setupPassword: typeof d.setupPassword === 'string' ? d.setupPassword : undefined,
          status: d.status || 'active',
          addedAt: d.addedAt,
          updatedAt: d.updatedAt,
        })));

        setFormSuccess(
          'Employee authorization saved and verified: ' + emailTrimmed
        );
        setSetupCode('');
        setSetupCodeEmail(emailTrimmed);
        setNewEmail('');
        setNewRole('employee');
        setNewCategory('regular');
      } catch (err) {
        setSetupCode('');
        setSetupCodeEmail(emailTrimmed);
        setFormError(
          'Save may have succeeded, but verification failed. Refresh the ' +
          'user list before attempting another Add. ' +
          (err instanceof Error ? err.message : '')
        );
      } finally {
        setActionLoading(false);
      }
      return;
    }

    // 2. Also ensure Supabase table reflects insert
    try {
      const { error } = await supabase.from('authorized_users').insert({
        email: emailTrimmed,
        role: newRole,
        employee_category: newCategory,
        status: 'active',
      });

      if (error) {
        if (
          error.code === 'PGRST205' ||
          error.code === '42P01' ||
          error.message?.includes('schema cache') ||
          error.message?.includes('Could not find the table')
        ) {
          setSchemaCacheNotice(
            'Note: "authorized_users" table is pending in Supabase. User has been authorized in the application and saved locally.'
          );
        } else {
          console.warn('Supabase insert notice:', error);
        }
      }
    } catch (err) {
      console.warn('Supabase sync notice:', err);
    }

    // Optimistically update list
    setUsers(prev => [
      { email: emailTrimmed, role: newRole, employeeCategory: newCategory, status: 'active' },
      ...prev.filter(u => u.email.toLowerCase() !== emailTrimmed),
    ]);

    setFormSuccess(`Successfully authorized ${emailTrimmed} (${newCategory.replace('_', ' ').toUpperCase()})!`);
    setSetupCode('');
    setSetupCodeEmail(emailTrimmed);
    setNewEmail('');
    setNewRole('employee');
    setNewCategory('regular');
    setActionLoading(false);
    setTimeout(() => setFormSuccess(null), 3500);
  };

  // Change user role
  const handleChangeRole = async (targetUser: AuthorizedUser, nextRole: UserRole) => {

    setFormError(null);
    setFormSuccess(null);

    // Protect the last admin
    if (targetUser.role === 'admin' && nextRole === 'employee' && totalAdmins <= 1) {
      setFormError('Cannot downgrade the only remaining Administrator. There must always be at least one Admin account.');
      return;
    }

    // 1. Update on server backend with verified admin token
    try {
      const res = await adminFetch('/api/auth/users/update-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetUser.email, role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || data.error || 'Failed to update user role.');
        return;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      return;
    }

    // Staging role changes are committed by the protected backend RPC.
    // Keep direct Supabase update only for legacy mode.
    if (!stagingSafeMode) {
      try {
        await supabase
          .from('authorized_users')
          .update({ role: nextRole, updated_at: new Date().toISOString() })
          .eq('email', targetUser.email.toLowerCase().trim());
      } catch {
        // Continue
      }
    }

    // Update state
    setUsers(prev =>
      prev.map(u => (u.email.toLowerCase() === targetUser.email.toLowerCase() ? { ...u, role: nextRole } : u))
    );

    setFormSuccess(`Updated role for ${targetUser.email} to ${nextRole.toUpperCase()}.`);
    setTimeout(() => setFormSuccess(null), 3000);
  };

  // Change employee category
  const handleChangeCategory = async (targetUser: AuthorizedUser, nextCategory: EmployeeCategory) => {
    setFormError(null);
    setFormSuccess(null);

    // 1. Update on server backend with verified admin token
    try {
      const res = await adminFetch('/api/auth/users/update-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetUser.email, employeeCategory: nextCategory }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || data.error || 'Failed to update user category.');
        return;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      return;
    }

    // Legacy mode only. Staging uses the protected backend RPC.
    if (!stagingSafeMode) {
      try {
        await supabase
          .from('authorized_users')
          .update({ employee_category: nextCategory, updated_at: new Date().toISOString() })
          .eq('email', targetUser.email.toLowerCase().trim());
      } catch {
        // Continue
      }
    }

    // Update state
    setUsers(prev =>
      prev.map(u => (u.email.toLowerCase() === targetUser.email.toLowerCase() ? { ...u, employeeCategory: nextCategory } : u))
    );

    setFormSuccess(`Updated category for ${targetUser.email} to ${nextCategory.replace('_', ' ').toUpperCase()}.`);
    setTimeout(() => setFormSuccess(null), 3000);
  };

  // Remove authorized user
  const handleRemoveUser = async (targetUser: AuthorizedUser) => {
    setFormError(null);
    setFormSuccess(null);

    // Prevent the current administrator from deleting their own account.
    if (
      currentAuthUser?.email?.trim().toLowerCase() ===
      targetUser.email.trim().toLowerCase()
    ) {
      setFormError('You cannot remove your own administrator account.');
      return;
    }

    // Protect the last admin
    if (targetUser.role === 'admin' && totalAdmins <= 1) {
      setFormError('Cannot remove the only remaining Administrator. There must always be at least one Admin account.');
      return;
    }

    if (!window.confirm(`Are you sure you want to remove authorization for "${targetUser.email}"? They will no longer be able to access the application.`)) {
      return;
    }

    // 1. Remove on server backend with verified admin token
    try {
      const res = await adminFetch('/api/auth/users/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetUser.email }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFormError(data.message || data.error || 'Failed to remove user.');
        return;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
      return;
    }


    setUsers(prev => prev.filter(u => u.email.toLowerCase() !== targetUser.email.toLowerCase()));
    setFormSuccess(`Removed authorization for ${targetUser.email}.`);
    setTimeout(() => setFormSuccess(null), 3000);
  };

  const handleSetSetupCode = async () => {
    if (!setupCodeEmail || setupCodeLoading) return;

    if (!/^[0-9]{6}$/.test(setupCode)) {
      setFormError('Setup Code must contain exactly 6 digits.');
      return;
    }

    const targetUser = users.find(
      u => u.email.trim().toLowerCase() ===
        setupCodeEmail.trim().toLowerCase()
    );

    if (
      targetUser?.setupCodeStatus === 'valid' ||
      targetUser?.setupCodeStatus === 'expired'
    ) {
      const confirmed = window.confirm(
        'Reissuing this Setup Code will invalidate the previous code. Do you want to continue?'
      );

      if (!confirmed) return;
    }

    setSetupCodeLoading(true);
    setFormError(null);
    setFormSuccess(null);

    try {
      const res = await adminFetch('/api/admin/set-setup-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: setupCodeEmail,
          setupCode,
          validDays: 7
        })
      });

      const data = await res.json();

      if (!res.ok || data.success !== true) {
        throw new Error(data.message || data.error || 'Failed to set Setup Code.');
      }

      setUsers(prev => prev.map(u =>
        u.email.trim().toLowerCase() === setupCodeEmail.trim().toLowerCase()
          ? { ...u, setupCodeStatus: 'valid' as const, setupCode }
          : u
      ));
      rememberIssuedSetupCode(setupCodeEmail, setupCode);

      setFormSuccess(`Setup Code successfully configured for ${setupCodeEmail}.`);
      setSetupCode('');
      setSetupCodeEmail(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Setup Code request failed.');
    } finally {
      setSetupCodeLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetPasswordEmail || resetPasswordLoading) return;
    if (resetPassword.length < 8 || resetPassword.length > 12) {
      setFormError('Password must contain 8 to 12 characters.');
      return;
    }
    setResetPasswordLoading(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const res = await adminFetch('/api/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetPasswordEmail, password: resetPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true) {
        throw new Error(data.message || data.error || 'Password was not updated.');
      }
      const email = resetPasswordEmail.trim().toLowerCase();
      const savedPassword = resetPassword;
      setUsers(prev => prev.map(user =>
        user.email.trim().toLowerCase() === email
          ? { ...user, passwordSetupCompleted: true, setupCodeStatus: 'used' as const, setupPassword: savedPassword }
          : user
      ));
      setFormSuccess(`Password updated for ${resetPasswordEmail}. They can sign in with it now.`);
      setResetPassword('');
      setResetPasswordEmail(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Password was not updated.');
    } finally {
      setResetPasswordLoading(false);
    }
  };

  const handleUserFile = async (file?: File) => {
    if (!file) return;
    setImportErrors([]);
    setImportNotice('');
    setImportedUsers([]);
    try {
      const result = await parseAuthorizedUsersFile(file);
      const participants = result.rows.filter(row => row.role !== 'admin');
      const skippedAdmins = result.rows.length - participants.length;
      setImportErrors(skippedAdmins
        ? [...result.errors, `${skippedAdmins} admin row${skippedAdmins === 1 ? '' : 's'} skipped. Admin accounts are not imported.`]
        : result.errors);
      setImportedUsers(result.errors.length ? [] : participants);
    } catch (err) {
      setImportErrors([err instanceof Error ? err.message : 'Could not read the user file.']);
    }
  };

  const handleImportUsers = async () => {
    if (!importedUsers.length || actionLoading) return;
    setActionLoading(true);
    setFormError(null);
    setImportNotice('');
    const failures: string[] = [];
    let saved = 0;
    try {
      for (const row of importedUsers) {
        if (row.role === 'admin') {
          failures.push(`${row.email}: admin accounts are not imported.`);
          continue;
        }
        const existing = users.find(user => user.email.toLowerCase() === row.email);
        if (existing?.role === 'admin') {
          failures.push(`${row.email}: this admin account was left unchanged.`);
          continue;
        }
        if (!existing) {
          const res = await adminFetch('/api/auth/users/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: row.email,
              role: row.role,
              employeeCategory: row.employeeCategory,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || data.success !== true) {
            failures.push(`${row.email}: ${data.error || data.message || 'Authorization was not saved.'}`);
            if (data.outcomeUnknown) break;
            continue;
          }
        }
        if (existing?.passwordSetupCompleted || row.setupCode === 'Used') {
          saved += 1;
          continue;
        }
        const codeRes = await adminFetch('/api/admin/set-setup-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: row.email, setupCode: row.setupCode, validDays: 7 }),
        });
        const codeData = await codeRes.json().catch(() => ({}));
        if (!codeRes.ok || codeData.success !== true) {
          failures.push(`${row.email}: user saved, setup code was not saved (${codeData.error || 'SETUP_CODE_NOT_SAVED'}).`);
          continue;
        }
        saved += 1;
      }
      await loadUsers();
      setImportedUsers([]);
      if (userFileRef.current) userFileRef.current.value = '';
      setImportNotice(failures.length
        ? `${saved} user${saved === 1 ? '' : 's'} imported. ${failures.length} row${failures.length === 1 ? '' : 's'} need attention.`
        : `${saved} user${saved === 1 ? '' : 's'} imported with setup codes.`);
      setImportErrors(failures);
    } catch (err) {
      setImportErrors([err instanceof Error ? err.message : 'Import stopped. Check the user list before trying again.']);
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="glass-panel p-6 sm:p-8">
      {setupCodeEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-md rounded-3xl border border-amber-500/30 bg-slate-950 p-6 shadow-2xl">
          <h4 className="text-amber-300 font-bold mb-3">
            Set One-Time Setup Code
          </h4>

          <p className="text-sm text-slate-400 mb-3">
            Employee: {setupCodeEmail}
          </p>

          <form onSubmit={(e) => {
            e.preventDefault();
            void handleSetSetupCode();
          }}>
            <label className="block text-xs text-slate-300 mb-2">
              Setup Code (6 digits) *
            </label>

            <input
              type="text"
              inputMode="numeric"
              value={setupCode}
              onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              minLength={6}
              maxLength={6}
              required
              autoComplete="off"
              autoFocus
              disabled={setupCodeLoading}
              className="w-full p-3 mb-4 rounded-lg bg-slate-900 border border-slate-700 text-white"
              placeholder="Enter employee setup code"
            />

            <div className="flex gap-3">
              <button
                type="submit"
                disabled={setupCodeLoading}
                className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 font-bold disabled:opacity-50"
              >
                {setupCodeLoading ? 'Saving...' : 'Save Setup Code'}
              </button>

              <button
                type="button"
                disabled={setupCodeLoading}
                onClick={() => {
                  setSetupCodeEmail(null);
                  setSetupCode('');
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white"
              >
                Cancel
              </button>
            </div>
          </form>
          </div>
        </div>
      )}

      {resetPasswordEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-3xl border border-amber-500/30 bg-slate-950 p-6 shadow-2xl">
            <h4 className="mb-3 font-bold text-amber-300">Reset Password</h4>
            <p className="mb-3 text-sm text-slate-400">Employee: {resetPasswordEmail}</p>
            <form onSubmit={(event) => {
              event.preventDefault();
              void handleResetPassword();
            }}>
              <label className="mb-2 block text-xs text-slate-300">{resetPasswordGenerated ? 'Regenerated password' : 'First setup password'}</label>
              <input
                type="text"
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value.slice(0, 12))}
                minLength={8}
                maxLength={12}
                required
                autoComplete="off"
                autoFocus
                disabled={resetPasswordLoading}
                className="mb-3 w-full rounded-lg border border-slate-700 bg-slate-900 p-3 font-mono text-lg tracking-widest text-[#FFCD00]"
                placeholder="No first setup password saved"
              />
              <p className="mb-3 text-sm text-white">{resetPasswordGenerated ? 'Regenerated password' : 'First setup password'}: <span className="font-mono tracking-widest text-[#FFCD00]">{resetPassword || '—'}</span></p>
              {!resetPassword && (
                <p className="mb-3 text-xs text-slate-400">This account was set up before its password was kept. Generate a new password or type one to save.</p>
              )}
              {formError && <p className="mb-3 text-xs text-rose-200">{formError}</p>}
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={resetPasswordLoading}
                  onClick={() => {
                    setResetPassword(generateResetPassword());
                    setResetPasswordGenerated(true);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-white"
                >
                  {resetPasswordGenerated ? 'Regenerate' : 'Generate'}
                </button>
                <button
                  type="submit"
                  disabled={resetPasswordLoading}
                  className="rounded-lg bg-amber-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-50"
                >
                  {resetPasswordLoading ? 'Saving...' : 'Save password'}
                </button>
                <button
                  type="button"
                  disabled={resetPasswordLoading}
                  onClick={() => {
                    setResetPasswordEmail(null);
                    setResetPassword('');
                    setResetPasswordGenerated(false);
                  }}
                  className="rounded-lg bg-slate-800 px-4 py-2 text-white"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-800">
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-400" />
            <span>Authorized users</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Configure participant accounts and their specific draw eligibility categories (Regular or Overseas).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadUsers()}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
            title="Refresh Users"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono font-semibold px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-300">
            {participantCount} Users ({totalAdmins} Admin{totalAdmins !== 1 ? 's' : ''} excluded)
          </span>
        </div>
      </div>

      {/* Schema Cache Notice */}
      {schemaCacheNotice && (
        <div className="mb-5 p-4 rounded-xl bg-blue-950/40 border border-blue-500/30 text-blue-200 text-xs flex items-start gap-2.5">
          <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-blue-300">Supabase Schema Status</div>
            <div className="mt-0.5 leading-relaxed">{schemaCacheNotice}</div>
          </div>
        </div>
      )}

      {/* Notifications */}
      {formError && (
        <div className="mb-5 p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5 animate-in fade-in">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="leading-relaxed">{formError}</div>
        </div>
      )}

      {formSuccess && (
        <div className="mb-5 p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2.5 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="leading-relaxed">{formSuccess}</div>
        </div>
      )}

      {/* ADD USER FORM */}
      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-5 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
              <Upload className="w-4 h-4 text-amber-400" />
              <span>Import Authorized Users</span>
            </h4>
            <p className="text-[11px] text-slate-500 mt-1">
              Columns: Authorized Email Address, Role, Participant Category, and Setup Code. A used code is exported as Used and can be imported again. Admin rows are skipped.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => exportAuthorizedUsers(users)}
              className="action-btn border border-slate-800 bg-slate-800 text-slate-200"
            >
              <Download className="h-4 w-4" />
              Export users
            </button>
            <button
              type="button"
              onClick={downloadUserImportTemplate}
              className="action-btn border border-slate-800 bg-slate-800 text-slate-200"
            >
              <Download className="h-4 w-4" />
              Download sample
            </button>
          </div>
        </div>
        <div
          onDragEnter={(event) => {
            event.preventDefault();
            setUserDragOver(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setUserDragOver(true);
          }}
          onDragLeave={() => setUserDragOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setUserDragOver(false);
            void handleUserFile(event.dataTransfer.files?.[0]);
          }}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
            userDragOver
              ? "border-[#FFCD00] bg-[#FFCD00]/10"
              : "border-slate-700 bg-slate-950/40"
          }`}
        >
          <input
            ref={userFileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(event) => {
              const file = event.target.files?.[0];
              void handleUserFile(file);
              event.target.value = "";
            }}
            className="hidden"
            id="user-file-input"
          />
          <label htmlFor="user-file-input" className="flex cursor-pointer flex-col items-center">
            <Upload className="mb-2 h-6 w-6 text-[#FFCD00]" />
            <span className="text-sm font-semibold text-white">
              Drag a user file here, or click to select
            </span>
            <span className="mt-1 text-xs text-slate-400">Excel (.xlsx, .xls) or CSV</span>
          </label>
        </div>
        {importedUsers.length > 0 && (
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-xs text-emerald-200">{importedUsers.length} users ready to import.</p>
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => { void handleImportUsers(); }}
              className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold disabled:opacity-50"
            >
              {actionLoading ? 'Importing...' : 'Import users'}
            </button>
          </div>
        )}
        {importNotice && <p className="mt-3 text-xs text-emerald-200">{importNotice}</p>}
        {importErrors.length > 0 && (
          <p className="mt-3 whitespace-pre-wrap text-xs text-rose-200">{importErrors.join('\n')}</p>
        )}
      </div>

      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-5 mb-8">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3 flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-amber-400" />
          <span>Add New Authorized User & Set Category</span>
        </h4>

        <form onSubmit={handleAddUser} className="flex flex-col md:flex-row items-center gap-3">
          {/* Email input */}
          <div className="relative flex-1 w-full">
            <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="e.g. participant@company.com or name@gmail.com"
              required
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white placeholder-slate-500 text-xs sm:text-sm focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Role selector */}
          <div className="w-full md:w-36">
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as UserRole)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs sm:text-sm focus:outline-none focus:border-amber-400"
            >
              <option value="employee">Participant</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          {/* Participant Category Selector */}
          <div className="w-full md:w-56">
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as EmployeeCategory)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs sm:text-sm focus:outline-none focus:border-amber-400"
            >
             <option value="regular">Regular</option>
             <option value="new_joiner">New Joiner</option>
             <option value="overseas">Overseas</option>
            </select>
          </div>

          {/* Add button */}
          <button
            type="submit"
            disabled={actionLoading || !newEmail.trim()}
            className="w-full md:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-bold text-xs uppercase tracking-wider transition-all disabled:opacity-50 shrink-0 shadow-md"
          >
            {actionLoading ? 'Authorizing...' : 'Authorize User'}
          </button>
        </form>
      </div>

      {/* SEARCH AND TABLE */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search user or category..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          {totalAdmins === 1 && (
            <div className="flex items-center gap-1.5 text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
              <Lock className="w-3.5 h-3.5" />
              <span>1 Admin remaining (Lockout protection active)</span>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500">
            <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs">Connecting to authorized users...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-slate-950/40 rounded-2xl border border-slate-800">
            {searchQuery ? `No authorized user found matching "${searchQuery}".` : 'No authorized users found.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-4">Authorized Email Address</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Participant Category</th>
                  <th className="py-3 px-4">Setup Code</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredUsers.map((u) => {
                  const isCurrentAuthUser = currentAuthUser?.email?.toLowerCase() === u.email.toLowerCase();
                  const isOnlyAdmin = u.role === 'admin' && totalAdmins <= 1;
                  const category = u.employeeCategory || 'regular';
                  const isDrawn = drawnEmails.some((email) => {
                    const drawnEmail = email?.trim().toLowerCase();
                    return Boolean(drawnEmail) && drawnEmail === u.email.trim().toLowerCase();
                  });

                  return (
                    <tr key={u.email} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{u.email}</span>
                          {isCurrentAuthUser && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-800 text-amber-300 border border-slate-700">
                              You
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        {u.role === 'admin' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                            <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                            <span>Admin</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 border border-slate-700">
                            <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                            <span>Participant</span>
                          </span>
                        )}
                      </td>

                      {/* Participant Category Badge & Switcher */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <select
                            value={category}
                            onChange={(e) => handleChangeCategory(u, e.target.value as EmployeeCategory)}
                            className={`text-xs px-2.5 py-1 rounded-lg border font-semibold outline-none transition-colors ${
                              category === 'overseas'
                                ? 'bg-purple-950/60 border-purple-500/40 text-purple-300'
                                : category === 'new_joiner'
                                  ? 'bg-blue-950/60 border-blue-500/40 text-blue-300'
                                  : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            <option value="regular">Regular</option>
                            <option value="new_joiner">New Joiner</option>
                            <option value="overseas">Overseas</option>
                          </select>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono tracking-widest text-amber-200">
                        {u.passwordSetupCompleted || u.setupCodeStatus === 'used'
                          ? 'Used'
                          : u.setupCode || '—'}
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                          u.status !== 'active'
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : isDrawn
                              ? 'bg-slate-700/40 text-slate-400 border border-slate-600/40'
                              : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            u.status !== 'active'
                              ? 'bg-rose-400'
                              : isDrawn ? 'bg-slate-400' : 'bg-emerald-400 animate-pulse'
                          }`} />
                          <span>{u.status !== 'active' ? u.status : isDrawn ? 'drawn' : 'active'}</span>
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {/* Switch Role Button */}
                          <button
                            onClick={() => handleChangeRole(u, u.role === 'admin' ? 'employee' : 'admin')}
                            disabled={isOnlyAdmin || isDrawn || actionLoading}
                            title={isOnlyAdmin ? 'Cannot downgrade the only administrator' : isDrawn ? 'Cannot change role after a completed draw' : `Change role to ${u.role === 'admin' ? 'Participant' : 'Admin'}`}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                              isOnlyAdmin || isDrawn || actionLoading
                                ? 'opacity-40 cursor-not-allowed bg-slate-800 text-slate-500'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                            }`}
                          >
                            <span>Set as {u.role === 'admin' ? 'Participant' : 'Admin'}</span>
                            </button>

                          <button
                            type="button"
                            disabled={resetPasswordLoading || u.status !== 'active'}
                            onClick={() => {
                              setResetPasswordEmail(u.email);
                              setResetPassword(u.setupPassword || '');
                              setResetPasswordGenerated(false);
                              setFormError(null);
                            }}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 transition-colors disabled:opacity-40"
                          >
                            <span className="inline-flex items-center gap-1">
                              <KeyRound className="h-3.5 w-3.5" />
                              Reset password
                            </span>
                          </button>

                          {stagingSafeMode &&
                            (u.role === 'employee' || u.role === 'admin') &&
                            u.status === 'active' &&
                            u.passwordSetupCompleted === false && (
                              <button
                                type="button"
                                disabled={setupCodeLoading}
                                onClick={() => {
                                  setSetupCodeEmail(u.email);
                                  setSetupCode('');
                                  setFormError(null);
                                }}
                                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30 hover:bg-amber-500/20 transition-colors"
                              >
                                {u.setupCodeStatus === 'valid' ||
                                 u.setupCodeStatus === 'expired'
                                  ? 'Reissue Setup Code'
                                  : 'Set Setup Code'}
                              </button>
                            )}
                          {/* Remove User Button */}
                          <button
                            onClick={() => handleRemoveUser(u)}
                            disabled={isOnlyAdmin || currentAuthUser?.email?.trim().toLowerCase() === u.email.trim().toLowerCase()}
                            title={
                              currentAuthUser?.email?.trim().toLowerCase() === u.email.trim().toLowerCase()
                                ? 'You cannot remove your own account'
                                : isOnlyAdmin
                                  ? 'Cannot remove the last administrator'
                                  : 'Revoke user authorization'
                            }
                            className={`p-1.5 rounded-lg transition-colors ${
                              isOnlyAdmin || currentAuthUser?.email?.trim().toLowerCase() === u.email.trim().toLowerCase()
                                ? 'opacity-40 cursor-not-allowed text-slate-600'
                                : 'text-slate-400 hover:text-rose-400 hover:bg-slate-800'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};


