import React, { useState } from 'react';
import { X, ArrowRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { TEST_ACCOUNT } from '../lib/testAccount';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type AuthTab = 'login' | 'register' | 'reset';

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    signInWithTestAccount,
    authLoading,
    authError,
    clearAuthError,
  } = useAuth();
  const { tr } = useI18n();

  const [tab, setTab] = useState<AuthTab>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setLocalError(null);
    setNotice(null);
    clearAuthError();
  };

  const handleClose = () => {
    setLocalError(null);
    setNotice(null);
    clearAuthError();
    onClose();
  };

  const handleTestAccountLogin = async () => {
    setLocalError(null);
    setNotice(null);
    clearAuthError();
    const testUser = await signInWithTestAccount();
    if (testUser) onSuccess();
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setNotice(null);
    const loggedInUser = await signInWithGoogle();
    if (loggedInUser) onSuccess();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);
    clearAuthError();

    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError(tr('请输入有效的电子邮箱地址', 'Please enter a valid email address'));
      return;
    }

    if (tab === 'reset') {
      const ok = await sendPasswordReset(cleanEmail);
      if (ok) {
        setNotice(
          tr(
            '重置密码邮件已发送，请查收邮箱（注意查看垃圾邮件箱）。',
            'Password reset email sent. Please check your inbox and spam folder.',
          ),
        );
      }
      return;
    }

    if (password.length < 6) {
      setLocalError(tr('密码长度至少为 6 位字符', 'Password must be at least 6 characters'));
      return;
    }

    if (tab === 'register') {
      if (!displayName.trim()) {
        setLocalError(tr('请填写姓名或公司简称', 'Please enter your name or company'));
        return;
      }
      const created = await registerWithEmail(cleanEmail, password, displayName.trim());
      if (created) {
        onSuccess();
      }
      return;
    }

    const signedIn = await signInWithEmail(cleanEmail, password);
    if (signedIn) {
      onSuccess();
    }
  };

  const errorText = localError || authError;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="relative w-full max-w-[440px] rounded-xl border border-[#d8e0e8] bg-white p-7 text-[#0f172a] shadow-[0_20px_50px_rgba(15,23,42,0.2)]">
        <button
          type="button"
          onClick={handleClose}
          aria-label={tr('关闭登录窗口', 'Close sign-in modal')}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="text-[12px] font-medium text-[#475569]">
          {tr('排芯 OpenPack 工作台', 'OpenPack Studio')}
        </div>
        <h2 id="auth-modal-title" className="mt-1 text-[22px] font-bold tracking-tight text-[#0f172a]">
          {tab === 'login'
            ? tr('登录账号', 'Sign in')
            : tab === 'register'
              ? tr('注册新账号', 'Create account')
              : tr('找回密码', 'Reset password')}
        </h2>

        <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg bg-[#f1f5f9] p-1 text-[12.5px] font-medium">
          <button
            type="button"
            onClick={() => switchTab('login')}
            className={`rounded-md py-1.5 transition-colors whitespace-nowrap ${
              tab === 'login' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            {tr('邮箱登录', 'Sign in')}
          </button>
          <button
            type="button"
            onClick={() => switchTab('register')}
            className={`rounded-md py-1.5 transition-colors whitespace-nowrap ${
              tab === 'register' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            {tr('邮箱注册', 'Register')}
          </button>
          <button
            type="button"
            onClick={() => switchTab('reset')}
            className={`rounded-md py-1.5 transition-colors whitespace-nowrap ${
              tab === 'reset' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            {tr('忘记密码', 'Reset')}
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3.5">
          {tab === 'register' && (
            <label className="block space-y-1 text-[12.5px]">
              <span className="font-medium text-[#334155]">
                {tr('姓名或公司简称', 'Name or company')}
              </span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={100}
                placeholder={tr('如：李工 / 华南 PACK 厂', 'e.g. Alex / Apex Packs')}
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[13.5px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
              />
            </label>
          )}

          <label className="block space-y-1 text-[12.5px]">
            <span className="font-medium text-[#334155]">{tr('电子邮箱', 'Email')}</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="name@company.com"
              className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[13.5px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
            />
          </label>

          {tab !== 'reset' && (
            <label className="block space-y-1 text-[12.5px]">
              <span className="font-medium text-[#334155]">
                {tab === 'register'
                  ? tr('密码（至少 6 位）', 'Password (min. 6 characters)')
                  : tr('密码', 'Password')}
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                placeholder={tr('请输入密码', 'Enter password')}
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-[13.5px] text-[#0f172a] outline-none transition-colors focus:border-[#1d4ed8]"
              />
            </label>
          )}

          {errorText && (
            <div
              role="alert"
              className="rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 py-2 text-[12.5px] leading-relaxed text-[#b42318]"
            >
              {errorText}
            </div>
          )}

          {notice && (
            <div className="rounded-lg border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-2 text-[12.5px] leading-relaxed text-[#065f46]">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={authLoading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1d4ed8] px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#1e40af] disabled:opacity-60 whitespace-nowrap"
          >
            <span>
              {authLoading
                ? tr('处理中...', 'Please wait...')
                : tab === 'login'
                  ? tr('邮箱登录并进入编辑器', 'Sign in & open studio')
                  : tab === 'register'
                    ? tr('注册并直接进入编辑器', 'Create account & open studio')
                    : tr('发送密码重置邮件', 'Send reset email')}
            </span>
            {!authLoading && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>

        <div className="mt-4 rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-[#92400e]">
              {tr('测试账号（免注册体验）', 'Test account (no sign-up)')}
            </span>
            <button
              type="button"
              disabled={authLoading}
              onClick={handleTestAccountLogin}
              className="rounded-lg bg-[#d97706] px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#b45309] disabled:opacity-60 whitespace-nowrap"
            >
              {tr('一键登录测试账号', 'Sign in as test user')}
            </button>
          </div>
          <div className="mt-1.5 font-mono text-[12px] text-[#78350f]">
            {TEST_ACCOUNT.email} / {TEST_ACCOUNT.password}
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[#92400e]">
            {tr(
              '共享体验账号，工程与询盘所有人可见，请勿存放真实客户资料。',
              'Shared sandbox account—projects are visible to everyone. Do not store real customer data.',
            )}
          </p>
        </div>

        <div className="my-4 flex items-center gap-3 text-[12px] text-[#94a3b8]">
          <span className="h-px flex-1 bg-[#e2e8f0]" />
          <span>{tr('或', 'or')}</span>
          <span className="h-px flex-1 bg-[#e2e8f0]" />
        </div>

        <button
          type="button"
          disabled={authLoading}
          onClick={handleGoogleLogin}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#cbd5e1] bg-white px-4 py-2.5 text-[13.5px] font-semibold text-[#0f172a] transition-colors hover:bg-[#f8fafc] disabled:opacity-60 whitespace-nowrap"
        >
          <span>{tr('使用 Google 账号一键登录', 'Continue with Google')}</span>
        </button>

        <p className="mt-4 text-center text-[11.5px] leading-relaxed text-[#64748b]">
          {tr(
            '邮箱注册无需验证，填邮箱和密码即可直接进入编辑器并同步云端工程。',
            'No email verification needed—register with email and password to open the studio right away.',
          )}
        </p>
      </div>
    </div>
  );
}
