import { useState, useEffect, useCallback, useRef } from "react";
import {
  LuckyDrawState,
  PrizeUnit,
  DrawRecord,
  PrizeCategory,
} from "./types/draw";
import { Navbar } from "./components/Navbar";
import { EmployeePage } from "./components/EmployeePage";
import { AdminPage } from "./components/AdminPage";
import { StageBoard } from "./components/StageBoard";
import { CelebrationModal } from "./components/CelebrationModal";
import { LoginPage } from "./components/LoginPage";

import { supabase } from "./supabase";
import { AccessDenied } from "./components/AccessDenied";
import { TermsGate } from "./components/TermsGate";
import { soundManager } from "./utils/audio";
import { useAuth } from "./contexts/AuthContext";
import { adminFetch } from "./utils/adminFetch";
import { StagingAdminReadOnly } from "./components/StagingAdminReadOnly";

const STAGING_MODE = import.meta.env.VITE_STAGING_INTEGRATION === "1";

const DEFAULT_STATE: LuckyDrawState = {
  eventName: "Lucky Draw 2026",
  prizes: [],
  availableUnitIds: [],
  drawRecords: [],
  isEnded: false,
  lastUpdated: new Date().toISOString(),
};

function participantDrawMessage(error?: string, message?: string): string {
  switch (error) {
    case "TERMS_NOT_ACCEPTED":
      return "Accept the terms before drawing.";
    case "DRAW_UNCONFIRMED":
    case "NETWORK_UNCONFIRMED":
      return "The draw result is unconfirmed. Spin stays locked until a confirmed status check shows you have not drawn.";
    case "DATABASE_REQUEST_FAILED":
    case "REQUEST_CONFLICT":
      return "The draw could not be confirmed. Check your status before trying again.";
    case "FORBIDDEN":
      return "You do not have permission to draw.";
    case "NO_ELIGIBLE_PRIZES":
    case "ALREADY_DRAWN":
      return message || "Drawing is not currently available.";
    default:
      return "Unable to draw. Check your status before trying again.";
  }
}

export default function App() {
  const {
    user,
    role,
    employeeCategory,
    isAuthorized,
    authLoading,
    tncAcceptedAt,
    refreshAuthorization,
    logout,
  } = useAuth();

  const [state, setState] = useState<LuckyDrawState>(DEFAULT_STATE);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [currentTab, setCurrentTab] = useState<"employee" | "admin" | "stage">(
    "employee",
  );
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [celebrationRecord, setCelebrationRecord] = useState<DrawRecord | null>(
    null,
  );
  const [, setIsLoading] = useState<boolean>(true);
  const [stateConfirmed, setStateConfirmed] = useState(false);
  const [stateNotice, setStateNotice] = useState<string | null>(null);
  const stateConfirmedRef = useRef(false);
  const stateRequestRef = useRef<Promise<boolean> | null>(null);
  const drawInFlightRef = useRef(false);
  const adminHomeForUid = useRef<string | null>(null);

  const [passwordGate, setPasswordGate] = useState<{
    uid: string;
    status: "checking" | "required" | "complete" | "error";
  } | null>(null);

  useEffect(() => {
    if (
      !STAGING_MODE ||
      !user?.uid ||
      !["employee", "admin"].includes(role || "") ||
      isAuthorized !== true
    )
      return;

    const uid = user.uid;
    let cancelled = false;

    setPasswordGate({ uid, status: "checking" });

    const check = async () => {
      try {
        const { data, error } = await supabase
          .from("authorized_users")
          .select("password_setup_completed")
          .eq("auth_user_id", uid)
          .maybeSingle();

        if (cancelled) return;

        setPasswordGate({
          uid,
          status:
            error || !data
              ? "error"
              : data.password_setup_completed === true
                ? "complete"
                : "required",
        });
      } catch {
        if (!cancelled) {
          setPasswordGate({ uid, status: "error" });
        }
      }
    };

    void check();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, role, isAuthorized]);

  // If role is employee, strictly prevent navigating to admin or stage view
  useEffect(() => {
    if (
      role === "employee" &&
      (currentTab === "admin" || currentTab === "stage")
    ) {
      setCurrentTab("employee");
    }
  }, [role, currentTab]);

  // Admins land on the Admin page after sign-in. A later Draw Page choice stays put.
  useEffect(() => {
    if (role !== "admin" || !user?.uid) return;
    if (adminHomeForUid.current === user.uid) return;
    adminHomeForUid.current = user.uid;
    setCurrentTab("admin");
  }, [role, user?.uid]);

  const fetchState = useCallback(async (): Promise<boolean> => {
    if (stateRequestRef.current) return stateRequestRef.current;
    const request = (async (): Promise<boolean> => {
      if (!user || !isAuthorized || !role) {
        setIsLoading(false);
        return false;
      }
      try {
        const response = await adminFetch("/api/state", { cache: "no-store" });
        if (!response.ok)
          throw new Error(`State unavailable (${response.status})`);
        const json = await response.json();
        if (!json.success || !json.data)
          throw new Error("State was not confirmed");
        const next = { ...json.data, isEnded: json.data.isEnded === true };
        stateRef.current = next;
        setState(next);
        stateConfirmedRef.current = true;
        setStateConfirmed(true);
        setStateNotice(null);
        return true;
      } catch (err) {
        console.error("Secure state read failed", err);
        if (stateConfirmedRef.current) {
          setStateNotice(
            "Status refresh failed. Showing the last confirmed result.",
          );
        } else {
          setStateNotice(
            "Lucky draw status could not be confirmed. Retry before drawing.",
          );
          setState((prev) => ({ ...prev, isEnded: false }));
        }
        return false;
      } finally {
        setIsLoading(false);
      }
    })();
    stateRequestRef.current = request;
    try {
      return await request;
    } finally {
      stateRequestRef.current = null;
    }
  }, [user?.uid, isAuthorized, role]);

  useEffect(() => {
    if (!user || !isAuthorized || !role) return;
    fetchState();
    const interval = setInterval(fetchState, 15000);
    return () => clearInterval(interval);
  }, [fetchState, user?.uid, isAuthorized, role, tncAcceptedAt]);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundManager.setMuted(next);
  };

  // The server and Supabase RPC alone choose the prize.
  // On network uncertainty, look up the persisted personal result. Never retry the draw.
  const handlePerformDraw = async (
    employeeName: string,
  ): Promise<{
    success: boolean;
    record?: DrawRecord;
    error?: string;
    message?: string;
  }> => {
    if (role !== "employee")
      return {
        success: false,
        error: "FORBIDDEN",
        message: "Admin cannot draw.",
      };
    if (!stateConfirmedRef.current)
      return {
        success: false,
        error: "STATE_UNCONFIRMED",
        message:
          "Lucky draw status could not be confirmed. Retry before drawing.",
      };
    const current = stateRef.current;
    if (current.isEnded)
      return {
        success: false,
        error: "NO_ELIGIBLE_PRIZES",
        message: "Drawing is not currently available.",
      };
    if (drawInFlightRef.current) {
      return {
        success: false,
        error: "DRAW_IN_FLIGHT",
        message: "A draw request is already in progress.",
      };
    }
    drawInFlightRef.current = true;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      let response: Response;
      try {
        response = await adminFetch("/api/draw", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ employeeName }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
      const json = await response.json();
      if (response.ok && json.success && json.record) {
        return { success: true, record: json.record };
      }
      if (json.error === "ALREADY_DRAWN") {
        const existing = await getPersistedOwnRecord();
        if (existing) return { success: true, record: existing };
      }
      return {
        success: false,
        error: json.error || "DRAW_FAILED",
        message: participantDrawMessage(json.error, json.message),
      };
    } catch {
      const existing = await getPersistedOwnRecord();
      if (existing) return { success: true, record: existing };
      return {
        success: false,
        error: "NETWORK_UNCONFIRMED",
        message:
          "The draw result is unconfirmed. Spin stays locked until a confirmed status check shows you have not drawn.",
      };
    } finally {
      drawInFlightRef.current = false;
    }
  };

  const getPersistedOwnRecord = async (): Promise<DrawRecord | null> => {
    try {
      const response = await adminFetch("/api/state", { cache: "no-store" });
      if (!response.ok) return null;
      const json = await response.json();
      if (json.success && json.data) {
        const next = { ...json.data, isEnded: json.data.isEnded === true };
        stateRef.current = next;
        setState(next);
        stateConfirmedRef.current = true;
        setStateConfirmed(true);
        setStateNotice(null);
        return json.data.drawRecords?.[0] || null;
      }
    } catch {
      /* Unknown result remains unconfirmed */
    }
    return null;
  };

  // Admin: Set prizes (Supabase append-only import)
  const handleSetPrizes = async (
    prizes: PrizeUnit[],
    append: boolean,
    eventName?: string,
  ): Promise<{ success: boolean; error?: string; warning?: string }> => {
    if (role !== "admin") {
      return {
        success: false,
        error: "Unauthorized: Admin session required",
      };
    }

    if (!append) {
      return {
        success: false,
        error: "Replace Mode is disabled. Use Append Mode.",
      };
    }

    try {
      const res = await adminFetch("/api/admin/set-prizes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prizes, append, eventName }),
      });

      const data = await res.json();

      // Import outcome is unknown. Never automatically retry.
      if (data.outcomeUnknown || data.error === "IMPORT_OUTCOME_UNKNOWN") {
        return {
          success: false,
          error:
            "Import outcome is unknown. Check Supabase inventory before uploading again. Do not retry blindly.",
        };
      }

      // Import was committed, but Admin State refresh failed.
      if (
        data.success === true &&
        data.importCommitted === true &&
        data.stateRefreshRequired === true
      ) {
        return {
          success: true,
          warning:
            data.warning ||
            "Import saved to Supabase, but inventory display needs refreshing. Do not upload the same file again.",
        };
      }

      // Confirmed import and refreshed authoritative Admin State.
      if (data.success === true && data.importCommitted === true && data.data) {
        setState(data.data);
        return {
          success: true,
          warning: data.warning,
        };
      }

      // Explicit rejection by backend.
      if (data.success === false && data.importCommitted === false) {
        return {
          success: false,
          error: data.message || data.error || "Import rejected by Supabase.",
        };
      }

      // Unexpected response must not be treated as confirmed failure.
      return {
        success: false,
        error:
          "Import status could not be confirmed. Verify Supabase inventory before trying again.",
      };
    } catch (err: unknown) {
      // Transport failure may occur after the database committed.
      // Do not automatically retry an import.
      console.error("Import request outcome uncertain:", err);

      return {
        success: false,
        error:
          "Connection interrupted or response unavailable. The import may have completed. Check Supabase inventory before trying again.",
      };
    }
  };

  // Admin demo: one server-chosen prize for the next employee who has not drawn.
  const handleDemoDrawNext = async () => {
    if (role !== "admin") return { success: false, error: "FORBIDDEN" };
    try {
      const res = await adminFetch("/api/admin/demo-draw-next", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true) {
        return {
          success: false,
          error: data.error || "DRAW_UNCONFIRMED",
          email: data.email,
        };
      }
      return {
        success: true,
        done: data.done === true,
        remaining: data.remaining,
        skippedNotReady: data.skippedNotReady,
        record: data.record,
      };
    } catch {
      return { success: false, error: "DRAW_UNCONFIRMED" };
    }
  };

  // Admin: clear prizes, draw records, and every user except the signed-in admin.
  const handleClearData = async () => {
    if (role !== "admin") return { success: false, error: "FORBIDDEN" };
    try {
      const res = await adminFetch("/api/admin/clear-event-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "CLEAR ALL DATA" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true || data.committed !== true) {
        return { success: false, error: data.error || "CLEAR_UNCONFIRMED" };
      }
      return {
        success: true,
        keptAdmins: data.keptAdmins,
        deletedUsers: data.deletedUsers,
        deletedPrizeItems: data.deletedPrizeItems,
        retainedPrizeCodes: data.retainedPrizeCodes,
      };
    } catch {
      return { success: false, error: "CLEAR_UNCONFIRMED" };
    }
  };

  // Admin: Reset draws
  const handleResetDraws = async () => {
    if (role !== "admin") return false;
    try {
      const res = await adminFetch("/api/admin/reset-draws", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ confirmation: "RESET ALL DRAWS" }),
      });
      const data = await res.json();
      if (res.ok && data.success === true && data.committed === true) {
        const refreshed = await fetchState();
        if (!refreshed) {
          window.alert(
            "Reset successfully committed to Supabase, but Dashboard refresh failed. Reload the page to verify. Do not repeat Reset.",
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
    if (role !== "admin") return false;
    try {
      const res = await adminFetch("/api/admin/seed-demo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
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
    if (role !== "admin") return false;
    try {
      const res = await adminFetch("/api/admin/update-event-name", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ eventName: name }),
      });
      const data = await res.json();
      if (data.success) {
        setState((prev) => ({ ...prev, eventName: name }));
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  // Admin: Remove prize category if unawarded
  const handleRemoveItem = async (baseCode: string) => {
    if (role !== "admin") return false;
    try {
      const res = await adminFetch("/api/admin/remove-prize-item", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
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
    if (role !== "admin")
      return { success: false, error: "Unauthorized: Admin session required" };
    try {
      const res = await adminFetch("/api/admin/edit-prize-item", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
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
          warning:
            data.warning ||
            "Edit saved to Supabase, but display refresh is required. Do not repeat the edit.",
        };
      }

      if (data.outcomeUnknown || data.error === "EDIT_OUTCOME_UNKNOWN") {
        return {
          success: false,
          error:
            "Edit outcome unknown. Check Supabase inventory before retrying.",
        };
      }

      if (data.editCommitted === false) {
        return {
          success: false,
          error: data.message || data.error || "Edit rejected by Supabase.",
        };
      }

      return {
        success: false,
        error:
          "Edit status unconfirmed. Check Supabase inventory before retrying.",
      };
    } catch (err: unknown) {
      console.error("Edit Prize request outcome uncertain:", err);
      return {
        success: false,
        error:
          "Edit result could not be confirmed. Check Supabase inventory before retrying.",
      };
    }
  };

  // 1. Auth Loading State
  if (authLoading) {
    return (
      <div className="min-h-screen  flex flex-col items-center justify-center text-amber-400 p-4">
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
  if (
    STAGING_MODE &&
    user &&
    (role === "employee" || role === "admin") &&
    isAuthorized === true
  ) {
    const gateStatus =
      passwordGate?.uid === user.uid ? passwordGate.status : "checking";

    if (gateStatus === "checking" || gateStatus === "error") {
      return (
        <div className="min-h-screen  text-amber-300 flex flex-col items-center justify-center gap-4 p-6">
          <p>
            {gateStatus === "checking"
              ? "Checking password setup status..."
              : "Password setup status could not be verified. Please refresh or contact Admin."}
          </p>
          {gateStatus === "error" && (
            <button onClick={() => void logout()} className="underline text-sm">
              Sign Out
            </button>
          )}
        </div>
      );
    }

    if (gateStatus === "required") {
      return (
        <div className="min-h-screen  text-amber-300 flex flex-col items-center justify-center gap-4 p-6 text-center">
          <h2 className="text-xl font-bold">Account Activation Required</h2>
          <p className="text-sm text-slate-300 max-w-md">
            Your account has not completed first-time activation. Please sign
            out, select "Set up password" on the login page, and activate using
            the Setup Code provided by Admin.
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
  if (role === "employee" && !tncAcceptedAt) {
    return (
      <TermsGate
        userEmail={user.email || ""}
        onAccepted={refreshAuthorization}
        onLogout={logout}
      />
    );
  }

  // 5. Show the page immediately. Draw stays locked until status is confirmed.
  const viewTab =
    role === "admin" && currentTab === "employee" ? "admin" : currentTab;

  return (
    <div className="min-h-screen text-[#f4efe4] flex flex-col relative overflow-x-hidden selection:bg-[#FFCD00] selection:text-[#07080d]">
      <div className="mx-auto flex min-h-screen w-full max-w-[1500px] flex-col px-4 sm:px-6">
        {/* Main Navigation */}
        <Navbar
          currentTab={viewTab}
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
          {viewTab === "employee" && role !== "admin" && (
            <EmployeePage
              state={state}
              stateConfirmed={stateConfirmed}
              stateNotice={stateNotice}
              onPerformDraw={handlePerformDraw}
              onOpenCelebration={setCelebrationRecord}
              onRefreshState={fetchState}
              canDraw={role === "employee"}
            />
          )}

          {/* Admin Page strictly restricted to Admin role */}
          {viewTab === "admin" && role === "admin" && STAGING_MODE && (
            <AdminPage
              stagingSafeMode={true}
              state={state}
              onSetPrizes={handleSetPrizes}
              onResetDraws={handleResetDraws}
              onClearData={handleClearData}
              onDemoDrawNext={handleDemoDrawNext}
              onSeedDemo={handleSeedDemo}
              onUpdateEventName={handleUpdateEventName}
              onRemoveItem={handleRemoveItem}
              onEditItem={handleEditItem}
              onRefreshState={fetchState}
            />
          )}
          {viewTab === "admin" && role === "admin" && !STAGING_MODE && (
            <AdminPage
              state={state}
              onSetPrizes={handleSetPrizes}
              onResetDraws={handleResetDraws}
              onClearData={handleClearData}
              onDemoDrawNext={handleDemoDrawNext}
              onSeedDemo={handleSeedDemo}
              onUpdateEventName={handleUpdateEventName}
              onRemoveItem={handleRemoveItem}
              onEditItem={handleEditItem}
              onRefreshState={fetchState}
            />
          )}

          {viewTab === "stage" && role === "admin" && STAGING_MODE && (
            <div>
              <div className="text-amber-200 text-center p-3">
                Spin writes a stage award. This browser chooses the winning
                code. Reset stays off. Server-side selection is still required
                before the event if the result must be auditable.
              </div>
              {state.topPrizes?.length ? (
                <StageBoard
                  state={state}
                  onRefreshState={fetchState}
                  stagingAwardMode
                  allowStageReset={false}
                />
              ) : (
                <div className="max-w-3xl mx-auto rounded-xl bg-slate-900 p-8 text-amber-300 text-center">
                  Configure TOP Prizes in Staging before opening the Stage
                  Wheel.
                </div>
              )}
            </div>
          )}
          {viewTab === "stage" && role === "admin" && !STAGING_MODE && (
            <StageBoard
              state={state}
              onGoToDraw={() => setCurrentTab("employee")}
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
        <footer className="py-6 text-center text-xs text-[#f4efe4]/50">
          <p className="flex items-center justify-center gap-1.5">
            <span>Â© 2026 Event Lucky Draw System. All Rights Reserved</span>
          </p>
        </footer>
      </div>
    </div>
  );
}
