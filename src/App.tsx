import { useState, useEffect, useCallback } from 'react';
import { LuckyDrawState, PrizeUnit, DrawRecord, PrizeCategory } from './types/draw';
import { Navbar } from './components/Navbar';
import { EmployeePage } from './components/EmployeePage';
import { AdminPage } from './components/AdminPage';
import { StageBoard } from './components/StageBoard';
import { CelebrationModal } from './components/CelebrationModal';
import { LoginPage } from './components/LoginPage';

import { supabase } from './supabase';
import { AccessDenied } from './components/AccessDenied';
import { TermsGate } from './components/TermsGate';
import { soundManager } from './utils/audio';
import { useAuth } from './contexts/AuthContext';
import { adminFetch } from './utils/adminFetch';
import { StagingAdminReadOnly } from './components/StagingAdminReadOnly';

const STAGING_MODE = import.meta.env.VITE_STAGING_INTEGRATION === '1';

const DEFAULT_STATE: LuckyDrawState = {
  eventName: 'Lucky Draw 2026',
  prizes: [],
  availableUnitIds: [],
  drawRecords: [],
  isEnded: false,
  lastUpdated: new Date().toISOString(),
};

export default function App() {
  const { user, role, employeeCategory, isAuthorized, authLoading, tncAcceptedAt, refreshAuthorization, logout } = useAuth();

  const [state, setState] = useState<LuckyDrawState>(DEFAULT_STATE);
  const [currentTab, setCurrentTab] = useState<'employee' | 'admin' | 'stage'>('employee');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [celebrationRecord, setCelebrationRecord] = useState<DrawRecord | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [passwordGate, setPasswordGate] = useState<{
    uid: string;
    status: 'checking' | 'required' | 'complete' | 'error';
  } | null>(null);

  useEffect(() => {
    if (!STAGING_MODE || !user?.uid || !['employee', 'admin'].includes(role || '') ||
        isAuthorized !== true) return;

    const uid = user.uid;
    let cancelled = false;

    setPasswordGate({ uid, status: 'checking' });

    const check = async () => {
      try {
        const { data, error } = await supabase
          .from('authorized_users')
          .select('password_setup_completed')
          .eq('auth_user_id', uid)
          .maybeSingle();

        if (cancelled) return;

        setPasswordGate({
          uid,
          status: error || !data
            ? 'error'
            : data.password_setup_completed === true
              ? 'complete'
              : 'required',
        });
      } catch {
        if (!cancelled) {
          setPasswordGate({ uid, status: 'error' });
        }
      }
    };

    void check();
    return () => { cancelled = true; };
  }, [user?.uid, role, isAuthorized]);

  // If role is employee, strictly prevent navigating to admin or stage view
  useEffect(() => {
    if (role === 'employee' && (currentTab === 'admin' || currentTab === 'stage')) {
      setCurrentTab('employee');
    }
  }, [role, currentTab]);

  const fetchState = useCallback(async (): Promise<boolean> => {
    if (!user || !isAuthorized || !role) {
      setIsLoading(false);
      return false;
    }
    try {
      const response = await adminFetch('/api/state', { cache: 'no-store' });
      if (!response.ok) throw new Error(`State unavailable (${response.status})`);
      const json = await response.json();
      if (!json.success || !json.data) throw new Error('State was not confirmed');
      setState(json.data);
      return true;
    } catch (err) {
      // Never fall back to old client cache or invent inventory upon a failed read.
      setState({ ...DEFAULT_STATE, isEnded: true, canAttemptDraw: false });
      console.error('Secure state read failed', err);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [user?.uid, isAuthorized, role]);

  useEffect(() => {
    if (!user || !isAuthorized || !role) return;
    fetchState();
    const interval = setInterval(fetchState, 15000);
    return () => clearInterval(interval);
  }, [fetchState, user?.uid, isAuthorized, role]);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
  };

  // The server and Supabase RPC alone choose the prize.
  // On network uncertainty, look up the persisted personal result. Never retry the draw.
  const handlePerformDraw = async (employeeName: string): Promise<{
    success: boolean; record?: DrawRecord; error?: string; message?: string
  }> => {
    if (role !== 'employee') return { success: false, error: 'FORBIDDEN', message: 'Admin cannot draw.' };
    if (STAGING_MODE && !state.canAttemptDraw) return {
      success: false, error: 'NO_ELIGIBLE_PRIZES', message: 'Drawing is not currently available.'
    };
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      let response: Response;
      try {
        response = await adminFetch('/api/draw', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ employeeName }), signal: controller.signal,
        });
      } finally { clearTimeout(timeout); }
      const json = await response.json();
      if (response.ok && json.success && json.record) {
        return { success: true, record: json.record };
      }
      if (json.error === 'ALREADY_DRAWN') {
        const existing = await getPersistedOwnRecord();
        if (existing) return { success: true, record: existing };
      }
      return { success: false, error: json.error || 'DRAW_FAILED', message: json.message || 'Please check your draw status.' };
    } catch {
      const existing = await getPersistedOwnRecord();
      if (existing) return { success: true, record: existing };
      return { success: false, error: 'NETWORK_UNCONFIRMED', message: 'Connection interrupted. Check your draw status before trying again.' };
    }
  };

  const getPersistedOwnRecord = async (): Promise<DrawRecord | null> => {
    try {
      const response = await adminFetch('/api/state', { cache: 'no-store' });
      if (!response.ok) return null;
      const json = await response.json();
      if (json.success && json.data) {
        setState(json.data);
        return json.data.drawRecords?.[0] || null;
      }
    } catch { /* Unknown result remains unconfirmed */ }
    return null;
  };

  // Admin: Set prizes (Supabase append-only import)
  const handleSetPrizes = async (
    prizes: PrizeUnit[],
    append: boolean,
    eventName?: string
  ): Promise<{ success: boolean; error?: string; warning?: string }> => {
    if (role !== 'admin') {
      return {
        success: false,
        error: 'Unauthorized: Admin session required'
      };
    }

    if (!append) {
      return {
        success: false,
        error: 'Replace Mode is disabled. Use Append Mode.'
      };
    }

    try {
      const res = await adminFetch('/api/admin/set-prizes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prizes, append, eventName }),
      });

      const data = await res.json();

      // Import outcome is unknown. Never automatically retry.
      if (data.outcomeUnknown || data.error === 'IMPORT_OUTCOME_UNKNOWN') {
        return {
          success: false,
          error: 'Import outcome is unknown. Check Supabase inventory before uploading again. Do not retry blindly.'
        };
      }

      // Import was committed, but Admin State refresh failed.
      if (data.success === true &&
          data.importCommitted === true &&
          data.stateRefreshRequired === true) {
        return {
          success: true,
          warning: data.warning ||
            'Import saved to Supabase, but inventory display needs refreshing. Do not upload the same file again.'
        };
      }

      // Confirmed import and refreshed authoritative Admin State.
      if (data.success === true &&
          data.importCommitted === true &&
          data.data) {
        setState(data.data);
        return {
          success: true,
          warning: data.warning
        };
      }

      // Explicit rejection by backend.
      if (data.success === false && data.importCommitted === false) {
        return {
          success: false,
          error: data.message || data.error || 'Import rejected by Supabase.'
        };
      }

      // Unexpected response must not be treated as confirmed failure.
      return {
        success: false,
        error: 'Import status could not be confirmed. Verify Supabase inventory before trying again.'
      };

    } catch (err: unknown) {
      // Transport failure may occur after the database committed.
      // Do not automatically retry an import.
      console.error('Import request outcome uncertain:', err);

      return {
        success: false,
        error: 'Connection interrupted or response unavailable. The import may have completed. Check Supabase inventory before trying again.'
      };
    }
  };

  // Admin: Reset draws
  const handleResetDraws = async () => {
    if (role !== 'admin') return false;
    try {
      const res = await adminFetch('/api/admin/reset-draws', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmation: 'RESET ALL DRAWS' }),
      });
      const data = await res.json();
      if (res.ok && data.success === true && data.committed === true) {
        const refreshed = await fetchState();
        if (!refreshed) {
          window.alert(
            'Reset successfully committed to Supabase, but Dashboard refresh failed. Reload the page to verify. Do not repeat Reset.'
          );
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Admin: Seed demo prizes
  const handleSeedDemo = async () => {
    if (role !== 'admin') return false;
    try {
      const res = await adminFetch('/api/admin/seed-demo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      if (data.success && data.data) {
        setState(data.data);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Admin: Update event name
  const handleUpdateEventName = async (name: string) => {
    if (role !== 'admin') return false;
    try {
      const res = await adminFetch('/api/admin/update-event-name', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ eventName: name }),
      });
      const data = await res.json();
      if (data.success) {
        setState(prev => ({ ...prev, eventName: name }));
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Admin: Remove prize category if unawarded
  const handleRemoveItem = async (baseCode: string) => {
    if (role !== 'admin') return false;
    try {
      const res = await adminFetch('/api/admin/remove-prize-item', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ baseCode }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setState(data.data);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Admin: Edit prize item (name, baseCode, category, totalQuantity)
  const handleEditItem = async (params: {
    originalBaseCode: string;
    newItemName: string;
    newBaseCode: string;
    newCategory: PrizeCategory;
    newTotalQuantity: number;
  }): Promise<{ success: boolean; error?: string; warning?: string }> => {
    if (role !== 'admin') return { success: false, error: 'Unauthorized: Admin session required' };
    try {
      const res = await adminFetch('/api/admin/edit-prize-item', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });
      const data = await res.json();

      if (data.editCommitted === true && data.success === true) {
        if (data.data) {
          setState(data.data);
          return { success: true, warning: data.warning };
        }
        return {
          success: true,
          warning: data.warning ||
            'Edit saved to Supabase, but display refresh is required. Do not repeat the edit.'
        };
      }

      if (data.outcomeUnknown || data.error === 'EDIT_OUTCOME_UNKNOWN') {
        return {
          success: false,
          error: 'Edit outcome unknown. Check Supabase inventory before retrying.'
        };
      }

      if (data.editCommitted === false) {
        return {
          success: false,
          error: data.message || data.error || 'Edit rejected by Supabase.'
        };
      }

      return {
        success: false,
        error: 'Edit status unconfirmed. Check Supabase inventory before retrying.'
      };
    } catch (err: unknown) {
      console.error('Edit Prize request outcome uncertain:', err);
      return {
        success: false,
        error: 'Edit result could not be confirmed. Check Supabase inventory before retrying.'
      };
    }
  };

  // 1. Auth Loading State
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#050811] flex flex-col items-center justify-center text-amber-400 p-4">
        <div className="w-12 h-12 border-4 border-amber-500/20 border-t-amber-400 rounded-full animate-spin mb-4" />
        <div className="font-serif-gala text-lg font-bold tracking-widest uppercase">
          Verifying Credentials...
        </div>
      </div>
    );
  }

  // 2. Unauthenticated: Render Login Page only
  if (!user) {
    return <LoginPage eventName={state.eventName} />;
  }

  // Staging: do not render T&C or Lucky Draw before password setup.
  if (STAGING_MODE && user && (role === 'employee' || role === 'admin') &&
      isAuthorized === true) {
    const gateStatus = passwordGate?.uid === user.uid
      ? passwordGate.status
      : 'checking';

    if (gateStatus === 'checking' || gateStatus === 'error') {
      return (
        <div className="min-h-screen bg-[#050811] text-amber-300 flex flex-col items-center justify-center gap-4 p-6">
          <p>{gateStatus === 'checking'
            ? 'Checking password setup status...'
            : 'Password setup status could not be verified. Please refresh or contact Admin.'}</p>
          {gateStatus === 'error' && (
            <button onClick={() => void logout()}
              className="underline text-sm">Sign Out</button>
          )}
        </div>
      );
    }

    if (gateStatus === 'required') {
      return (
        <div className="min-h-screen bg-[#050811] text-amber-300 flex flex-col items-center justify-center gap-4 p-6 text-center">
          <h2 className="text-xl font-bold">Account Activation Required</h2>
          <p className="text-sm text-slate-300 max-w-md">
            Your account has not completed first-time activation.
            Please sign out, select "Set up password" on the login page,
            and activate using the Setup Code provided by Admin.
          </p>
          <button
            onClick={() => void logout()}
            className="px-6 py-3 rounded-xl bg-amber-400 text-slate-950 font-bold"
          >
            Sign Out
          </button>
        </div>
      );
    }
  }

  // 3. Authenticated but Not Authorized: Render Access Denied with exact message
  if (isAuthorized === false) {
    return <AccessDenied />;
  }

  // 4. Authenticated & Authorized, but T&C acceptance is pending in database
  if (role === 'employee' && !tncAcceptedAt) {
    return (
      <TermsGate
        userEmail={user.email || ''}
        onAccepted={refreshAuthorization}
        onLogout={logout}
      />
    );
  }

  // 5. Initializing App State Loading
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#050811] flex flex-col items-center justify-center text-amber-400 p-4">
        <div className="w-12 h-12 border-4 border-amber-500/20 border-t-amber-400 rounded-full animate-spin mb-4" />
        <div className="font-serif-gala text-xl font-bold tracking-widest uppercase">
          Loading Lucky Draw...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col relative overflow-x-hidden selection:bg-amber-500 selection:text-slate-950">
      {/* Background ambient gala lights */}
      <div className="fixed top-0 left-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="fixed bottom-0 right-1/4 w-96 h-96 bg-rose-600/10 rounded-full blur-[120px] pointer-events-none" />

      {/* Main Navigation */}
      <Navbar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        remainingPrizes={state.availableUnitIds.length}
        totalDraws={state.drawRecords.length}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        eventName={state.eventName}
        role={role}
        userEmail={user.email}
        onLogout={logout}
      />

      {/* Body Content based on Active Tab & Role Protection */}
      <main className="flex-1 pb-16">
        {currentTab === 'employee' && (
          <EmployeePage
            state={state}
            onPerformDraw={handlePerformDraw}
            onOpenCelebration={setCelebrationRecord}
            onRefreshState={fetchState}
            canDraw={role === 'employee'}
          />
        )}

        {/* Admin Page strictly restricted to Admin role */}
        {currentTab === 'admin' && role === 'admin' && STAGING_MODE && (
          <AdminPage
            stagingSafeMode={true}
            state={state}
            onSetPrizes={handleSetPrizes}
            onResetDraws={handleResetDraws}
            onSeedDemo={handleSeedDemo}
            onUpdateEventName={handleUpdateEventName}
            onRemoveItem={handleRemoveItem}
            onEditItem={handleEditItem}
            onRefreshState={fetchState}
          />
        )}
        {currentTab === 'admin' && role === 'admin' && !STAGING_MODE && (
          <AdminPage
            state={state}
            onSetPrizes={handleSetPrizes}
            onResetDraws={handleResetDraws}
            onSeedDemo={handleSeedDemo}
            onUpdateEventName={handleUpdateEventName}
            onRemoveItem={handleRemoveItem}
            onEditItem={handleEditItem}
            onRefreshState={fetchState}
          />
        )}

        {currentTab === 'stage' && role === 'admin' && STAGING_MODE && (
          <div>
            <div className="text-amber-200 text-center p-3">Staging Stage Preview â€” awards and resets are disabled pending confirmed RPC integration.</div>
            {state.topPrizes?.length ? <StageBoard state={state} onRefreshState={fetchState} stagingAwardMode allowStageReset={false} /> :
              <div className="max-w-3xl mx-auto rounded-xl bg-slate-900 p-8 text-amber-300 text-center">Configure TOP Prizes in Staging before opening the Stage Wheel preview.</div>}
          </div>
        )}
        {currentTab === 'stage' && role === 'admin' && !STAGING_MODE && (
          <StageBoard
            state={state}
            onGoToDraw={() => setCurrentTab('employee')}
            onRefreshState={fetchState}
          />
        )}
      </main>

      {/* Celebration Winner Screen Modal */}
      {celebrationRecord && (
        <CelebrationModal
          record={celebrationRecord}
          onClose={() => setCelebrationRecord(null)}
          eventName={state.eventName}
        />
      )}

      {/* Footer */}
      <footer className="border-t border-slate-900 py-6 text-center text-xs text-slate-400">
        <p className="flex items-center justify-center gap-1.5">
          <span>Â© 2026 Event Lucky Draw System. All Rights Reserved</span>
        </p>
      </footer>
    </div>
  );
}
