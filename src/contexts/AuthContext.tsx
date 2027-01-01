import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { ensureUserProfile, type CloudUserProfile } from '../services/cloudStore';
import { TEST_ACCOUNT } from '../lib/testAccount';

const ADMIN_EMAIL = 'leven.zsh@gmail.com';

interface AuthContextValue {
  user: User | null;
  profile: CloudUserProfile | null;
  isAdmin: boolean;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<User | null>;
  signInWithEmail: (email: string, password: string) => Promise<User | null>;
  registerWithEmail: (email: string, password: string, displayName: string) => Promise<User | null>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  signInWithTestAccount: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function friendlyAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('popup-closed-by-user')) return '已取消登录窗口';
  if (raw.includes('popup-blocked')) return '浏览器拦截了登录弹窗，请允许弹窗后重试';
  if (raw.includes('operation-not-allowed')) {
    return '尚未在 Firebase 控制台开启「电子邮件/密码」登录方式（Authentication → Sign-in method → Email/Password）';
  }
  if (raw.includes('email-already-in-use')) return '该邮箱已注册，请直接切换到「邮箱登录」';
  if (raw.includes('invalid-email')) return '邮箱格式不正确';
  if (raw.includes('weak-password')) return '密码强度不足，请至少输入 6 位字符';
  if (raw.includes('invalid-credential') || raw.includes('wrong-password') || raw.includes('user-not-found')) {
    return '邮箱或密码不正确';
  }
  if (raw.includes('too-many-requests')) return '操作过于频繁，请稍后再试';
  return '认证失败，请检查网络或稍后重试';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<CloudUserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Email verification is not configured: registration signs the user in
  // directly and cloud sync works without a verification step.
  const syncProfile = useCallback(async (nextUser: User) => {
    try {
      const p = await ensureUserProfile(nextUser);
      setProfile(p);
    } catch (err) {
      console.error('Failed to sync user profile:', err);
      setProfile({
        uid: nextUser.uid,
        displayName: nextUser.displayName || nextUser.email?.split('@')[0] || '用户',
        email: nextUser.email || '',
        photoURL: nextUser.photoURL || undefined,
        plan: 'free',
      });
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        await syncProfile(nextUser);
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [syncProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err) {
      setAuthError(friendlyAuthError(err));
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      return cred.user;
    } catch (err) {
      setAuthError(friendlyAuthError(err));
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = displayName.trim().slice(0, 100);
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        setUser(cred.user);
        setProfile({
          uid: cred.user.uid,
          displayName: cleanName || email.trim().split('@')[0] || '用户',
          email: cred.user.email || email.trim(),
          plan: 'free',
        });
        return cred.user;
      } catch (err) {
        setAuthError(friendlyAuthError(err));
        return null;
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return true;
    } catch (err) {
      setAuthError(friendlyAuthError(err));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signInWithTestAccount = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      try {
        const cred = await signInWithEmailAndPassword(
          auth,
          TEST_ACCOUNT.email,
          TEST_ACCOUNT.password,
        );
        return cred.user;
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const notProvisioned =
          raw.includes('user-not-found') ||
          raw.includes('invalid-credential') ||
          raw.includes('invalid-login-credentials');
        if (!notProvisioned) throw err;
        // First use: provision the shared test account, then it exists for
        // every later visitor. If it was already taken with another
        // password, surface that instead of silently failing.
        try {
          const cred = await createUserWithEmailAndPassword(
            auth,
            TEST_ACCOUNT.email,
            TEST_ACCOUNT.password,
          );
          await updateProfile(cred.user, { displayName: TEST_ACCOUNT.displayName });
          return cred.user;
        } catch (createErr) {
          const createRaw = createErr instanceof Error ? createErr.message : String(createErr);
          if (createRaw.includes('email-already-in-use')) {
            setAuthError('测试账号密码已被更改，请联系管理员在 Firebase 控制台重置该账号');
            return null;
          }
          throw createErr;
        }
      }
    } catch (err) {
      setAuthError(friendlyAuthError(err));
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setProfile(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);
  // Admin still requires a verified email (Google sign-in satisfies this):
  // without it, anyone could register the admin address unverified and
  // gain catalog write access. Normal users need no verification.
  const isAdmin = Boolean(user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAdmin,
        authReady,
        authLoading,
        authError,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        signInWithTestAccount,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
