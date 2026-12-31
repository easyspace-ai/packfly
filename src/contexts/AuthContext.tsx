import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { ensureUserProfile, type CloudUserProfile } from '../services/cloudStore';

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
  resendVerificationEmail: () => Promise<boolean>;
  refreshEmailVerification: () => Promise<boolean>;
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

  const syncProfileIfVerified = useCallback(async (nextUser: User) => {
    if (!nextUser.emailVerified) {
      setProfile({
        uid: nextUser.uid,
        displayName: nextUser.displayName || nextUser.email?.split('@')[0] || '用户',
        email: nextUser.email || '',
        photoURL: nextUser.photoURL || undefined,
        plan: 'free',
      });
      return;
    }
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
        await syncProfileIfVerified(nextUser);
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, [syncProfileIfVerified]);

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
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal if SMTP/throttle blocks initial email; user can resend inside banner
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

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return false;
    setAuthLoading(true);
    setAuthError(null);
    try {
      await sendEmailVerification(auth.currentUser);
      return true;
    } catch (err) {
      setAuthError(friendlyAuthError(err));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const refreshEmailVerification = useCallback(async () => {
    if (!auth.currentUser) return false;
    setAuthLoading(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshed = auth.currentUser;
      if (refreshed?.emailVerified) {
        setUser(refreshed);
        await syncProfileIfVerified(refreshed);
        return true;
      }
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, [syncProfileIfVerified]);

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
        resendVerificationEmail,
        refreshEmailVerification,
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
