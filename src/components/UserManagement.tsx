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
  Plane
} from 'lucide-react';
import { supabase } from '../supabase';
import { AuthorizedUser, UserRole, EmployeeCategory } from '../types/auth';
import { useAuth } from '../contexts/AuthContext';
import { adminFetch } from '../utils/adminFetch';

export const UserManagement: React.FC<{ stagingSafeMode?: boolean; drawnEmails?: string[] }> = ({
  stagingSafeMode = false,
  drawnEmails = [],
}) => {
  const { user: currentAuthUser } = useAuth();
  const [users, setUsers] = useState<
    (AuthorizedUser & {
      setupCodeStatus?: 'not_created' | 'valid' | 'expired' | 'used';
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
          status: d.status || 'active',
          addedAt: d.addedAt,
          updatedAt: d.updatedAt,
        })));

        setFormSuccess(
          'Employee authorization saved and verified: ' + emailTrimmed
        );
        setNewEmail('');
        setNewRole('employee');
        setNewCategory('regular');
      } catch (err) {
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

    if (!/^[0-9]{4,8}$/.test(setupCode)) {
      setFormError('Setup Code must contain 4 to 8 digits only.');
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
          ? { ...u, setupCodeStatus: 'valid' as const }
          : u
      ));

      setFormSuccess(`Setup Code successfully configured for ${setupCodeEmail}.`);
      setSetupCode('');
      setSetupCodeEmail(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Setup Code request failed.');
    } finally {
      setSetupCodeLoading(false);
    }
  };

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-xl">
      {setupCodeEmail && (
        <div className="mb-6 p-5 rounded-xl border border-amber-500/30 bg-slate-950">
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
              Setup Code (4-8 digits)
            </label>

            <input
              type="password"
              value={setupCode}
              onChange={(e) => setSetupCode(e.target.value)}
              minLength={4}
              maxLength={8}
              required
              autoComplete="off"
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
            {users.length} Users ({totalAdmins} Admin{totalAdmins !== 1 ? 's' : ''})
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
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredUsers.map((u) => {
                  const isCurrentAuthUser = currentAuthUser?.email?.toLowerCase() === u.email.toLowerCase();
                  const isOnlyAdmin = u.role === 'admin' && totalAdmins <= 1;
                  const category = u.employeeCategory || 'regular';
                  const isDrawn = drawnEmails.some(email => email.trim().toLowerCase() === u.email.trim().toLowerCase());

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

                          {stagingSafeMode &&
                            (u.role === 'employee' || u.role === 'admin') &&
                            u.status === 'active' &&
                            u.passwordSetupCompleted === false && (
                              <button
                                type="button"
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


