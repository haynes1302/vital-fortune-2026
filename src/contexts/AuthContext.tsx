import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import { AuthContextType, UserRole, EmployeeCategory } from '../types/auth';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<{ uid: string; email: string | null } | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [employeeCategory, setEmployeeCategory] = useState<EmployeeCategory | null>(null);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [tncAcceptedAt, setTncAcceptedAt] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const checkUserAuthorization = useCallback(async (emailString: string | null | undefined, userUid?: string) => {
    if (!emailString) {
      setIsAuthorized(false);
      setRole(null);
      setEmployeeCategory(null);
      setTncAcceptedAt(null);
      return;
    }

    // Strict Supabase Auth UID + email match. Never authorize via local files or email alone.
    try {
      if (!userUid) throw new Error('Missing verified auth user id');
      const { data, error } = await supabase.from('authorized_users')
        .select('auth_user_id,email,role,status,employee_category,tnc_accepted_at')
        .eq('auth_user_id', userUid).maybeSingle();
      if (error || !data || data.status !== 'active' ||
          data.auth_user_id !== userUid ||
          data.email?.trim().toLowerCase() !== emailString.trim().toLowerCase() ||
          !['admin','employee'].includes(data.role)) {
        throw new Error('No matching active authorization');
      }
      setRole(data.role as UserRole);
      setEmployeeCategory(data.role === 'employee' ? data.employee_category as EmployeeCategory : null);
      setIsAuthorized(true);
      setTncAcceptedAt(data.tnc_accepted_at || null);
    } catch {
      setRole(null);
      setEmployeeCategory(null);
      setIsAuthorized(false);
      setTncAcceptedAt(null);
    }
  }, []);

  useEffect(() => {
    // 1. Check initial session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      console.log('[Supabase Auth] getSession initial:', session?.user?.email || 'No session');
      if (session?.user) {
        setUser({ uid: session.user.id, email: session.user.email || null });
        await checkUserAuthorization(session.user.email, session.user.id);
      } else {
        setUser(null);
        setRole(null);
        setEmployeeCategory(null);
        setIsAuthorized(null);
        setTncAcceptedAt(null);
      }
      setAuthLoading(false);
    });

    // 2. Listen to auth state transitions
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('[Supabase Auth Event]:', event, 'user:', session?.user?.email);
      if (session?.user) {
        setUser({ uid: session.user.id, email: session.user.email || null });
        await checkUserAuthorization(session.user.email, session.user.id);
      } else {
        setUser(null);
        setRole(null);
        setEmployeeCategory(null);
        setIsAuthorized(null);
        setTncAcceptedAt(null);
      }
      setAuthLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [checkUserAuthorization]);

  const login = async (email: string, password: string) => {
    setAuthError(null);
    setAuthLoading(true);
    const trimmedEmail = email.toLowerCase().trim();

    try {
      console.log('[Supabase Auth] Calling signInWithPassword for:', trimmedEmail);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        console.error('[Supabase Auth signInWithPassword Error]', {
          name: error.name,
          message: error.message,
          status: error.status,
          code: (error as any).code,
        });

        // Retain and log real error details for transparent diagnosis
        const rawCode = (error as any).code || error.name || 'error';
        const status = error.status ? `(status ${error.status}, code: ${rawCode})` : `(${rawCode})`;
        const message = `${error.message} ${status}`;
        
        setAuthError(message);
        return { success: false, error: message };
      }

      console.log('[Supabase Auth Login Succeeded]', data.user?.email);
      if (data.user) {
        setUser({ uid: data.user.id, email: data.user.email || null });
        await checkUserAuthorization(data.user.email, data.user.id);
      }

      return { success: true };
    } catch (err: unknown) {
      console.error('[Supabase Auth Login Exception]', err);
      const message = err instanceof Error ? err.message : 'Failed to sign in. Please try again.';
      setAuthError(message);
      return { success: false, error: message };
    } finally {
      setAuthLoading(false);
    }
  };

  const signup = async (email: string, password: string) => {
    setAuthError(null);
    setAuthLoading(true);
    const trimmedEmail = email.toLowerCase().trim();

    try {
      console.log('[Supabase Auth] Calling signUp for:', trimmedEmail);
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
      });

      if (error) {
        const isAlreadyRegistered =
          error.message.toLowerCase().includes('already registered') ||
          (error as any).code === 'user_already_exists';

        if (isAlreadyRegistered) {
          console.info('[Supabase Auth signUp] User already registered:', trimmedEmail);
        } else {
          console.error('[Supabase Auth signUp Error]', error);
        }

        let message = error.message;
        if (isAlreadyRegistered) {
          message =
            'This user is already registered in Supabase Authentication. Please enter your password to sign in.';
        }
        setAuthError(message);
        return { success: false, error: message };
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        const message =
          'This user is already registered in Supabase Authentication. Please enter your existing password to sign in.';
        setAuthError(message);
        return { success: false, error: message };
      }

      if (data.session && data.user) {
        setUser({ uid: data.user.id, email: data.user.email || null });
        await checkUserAuthorization(data.user.email, data.user.id);
      } else if (data.user && !data.session) {
        const message = 'Account created. Please check your inbox to confirm your email or sign in.';
        setAuthError(message);
        return { success: true, error: message };
      }

      return { success: true };
    } catch (err: unknown) {
      console.error('[Supabase Auth signUp Exception]', err);
      const message = err instanceof Error ? err.message : 'Failed to create account.';
      setAuthError(message);
      return { success: false, error: message };
    } finally {
      setAuthLoading(false);
    }
  };

  const updatePassword = async (newPassword: string) => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      console.log('[Supabase Auth] Calling updateUser({ password }) with active session...');
      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        console.error('[Supabase Auth updateUser Error]', error);
        const rawCode = (error as any).code || error.name || 'error';
        const status = error.status ? `(status ${error.status}, code: ${rawCode})` : `(${rawCode})`;
        const message = `${error.message} ${status}`;
        setAuthError(message);
        return { success: false, error: message };
      }

      console.log('[Supabase Auth Password Successfully Updated]', data.user?.email);
      if (data.user) {
        setUser({ uid: data.user.id, email: data.user.email || null });
        await checkUserAuthorization(data.user.email, data.user.id);
      }

      return { success: true };
    } catch (err: unknown) {
      console.error('[Supabase Auth updateUser Exception]', err);
      const message = err instanceof Error ? err.message : 'Failed to update password.';
      setAuthError(message);
      return { success: false, error: message };
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = async () => {
    setAuthLoading(true);
    try {
      await supabase.auth.signOut();
      setUser(null);
      setRole(null);
      setEmployeeCategory(null);
      setIsAuthorized(null);
      setTncAcceptedAt(null);
    } finally {
      setAuthLoading(false);
    }
  };

  const refreshAuthorization = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user?.email) {
      await checkUserAuthorization(session.user.email, session.user.id);
    }
  };

  const getIdToken = async (): Promise<string | null> => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || null;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        employeeCategory,
        isAuthorized,
        authLoading,
        authError,
        tncAcceptedAt,
        login,
        signup,
        updatePassword,
        logout,
        refreshAuthorization,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
