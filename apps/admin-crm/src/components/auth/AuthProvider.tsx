'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import type { UserSummary } from '@gvya/shared-types';
import { ApiError, apiRequest, configureApiAuth } from '@/lib/api-client';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase';

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'forbidden'
  | 'authenticated'
  | 'firebase-unconfigured'
  | 'service-error';

interface AuthContextValue {
  status: AuthStatus;
  profile: UserSummary | null;
  errorMessage: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [profile, setProfile] = useState<UserSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);

  const loadBackendProfile = useCallback(async (user: FirebaseUser) => {
    configureApiAuth(
      async (forceRefresh = false) => user.getIdToken(forceRefresh),
      () => {
        setProfile(null);
        setStatus('unauthenticated');
      },
    );

    try {
      const me = await apiRequest<UserSummary>('/users/me');
      if (me.status !== 'ACTIVE') {
        setProfile(me);
        setErrorMessage('Your account is suspended or inactive.');
        setStatus('forbidden');
        return;
      }
      // Strictly enforce role returned by NestJS/PostgreSQL (never trust client state).
      if (me.role !== 'ADMIN' && me.role !== 'INSTRUCTOR') {
        setProfile(me);
        setErrorMessage(
          'This portal is restricted to authorized GVYA administrators and instructors.',
        );
        setStatus('forbidden');
        return;
      }
      setProfile(me);
      setErrorMessage(null);
      setStatus('authenticated');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setProfile(null);
        setErrorMessage('Session expired. Please sign in again.');
        setStatus('unauthenticated');
      } else if (err instanceof ApiError && err.status === 403) {
        setProfile(null);
        setErrorMessage(err.message);
        setStatus('forbidden');
      } else {
        setProfile(null);
        setErrorMessage(
          err instanceof Error
            ? `Unable to verify your account with GVYA API: ${err.message}`
            : 'Unable to reach GVYA backend API.',
        );
        setStatus('service-error');
      }
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setStatus('firebase-unconfigured');
      return;
    }
    const auth = getFirebaseAuth();
    if (!auth) {
      setStatus('firebase-unconfigured');
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        configureApiAuth(async () => null);
        setProfile(null);
        setStatus('unauthenticated');
        return;
      }
      setStatus('loading');
      await loadBackendProfile(user);
    });

    return () => unsubscribe();
  }, [loadBackendProfile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error('Firebase Web configuration is missing.');
      }
      setErrorMessage(null);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setFirebaseUser(cred.user);
      await loadBackendProfile(cred.user);
    },
    [loadBackendProfile],
  );

  const signOut = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth) {
      await firebaseSignOut(auth);
    }
    configureApiAuth(async () => null);
    setFirebaseUser(null);
    setProfile(null);
    setErrorMessage(null);
    setStatus('unauthenticated');
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadBackendProfile(firebaseUser);
    }
  }, [firebaseUser, loadBackendProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      profile,
      errorMessage,
      signIn,
      signOut,
      refreshProfile,
    }),
    [status, profile, errorMessage, signIn, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
