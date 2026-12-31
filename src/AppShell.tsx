import { useEffect, useState } from 'react';
import App from './App';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { I18nProvider, useI18n } from './contexts/I18nContext';
import { AdminConsole } from './pages/AdminConsole';
import { LandingPage } from './pages/LandingPage';
import { hydrateRuntimeCatalogFromCloud } from './services/catalogService';

type RouteView = 'landing' | 'editor' | 'admin';

function parseRouteFromHash(): { view: RouteView; isShare: boolean; wantsLogin: boolean } {
  const hash = window.location.hash || '';
  if (hash.startsWith('#share=')) {
    return { view: 'editor', isShare: true, wantsLogin: false };
  }
  if (hash === '#/admin' || hash === '#admin') {
    return { view: 'admin', isShare: false, wantsLogin: false };
  }
  if (hash === '#/editor' || hash === '#editor') {
    return { view: 'editor', isShare: false, wantsLogin: false };
  }
  if (hash === '#/login' || hash === '#login') {
    return { view: 'landing', isShare: false, wantsLogin: true };
  }
  return { view: 'landing', isShare: false, wantsLogin: false };
}

function EmailVerificationBanner() {
  const { user, resendVerificationEmail, refreshEmailVerification, authLoading } = useAuth();
  const { tr } = useI18n();
  const [msg, setMsg] = useState<string | null>(null);

  if (!user || user.emailVerified) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#fde68a] bg-[#fffbeb] px-4 py-2 text-[12.5px] text-[#92400e]">
      <span>
        {tr('你的邮箱 ', 'Your email ')}
        <strong>{user.email}</strong>
        {tr(
          ' 尚未完成验证，验证后即可开启云端工程与询盘同步。',
          ' is not verified yet. Verify it to enable cloud sync for projects and inquiries.',
        )}
        {msg && <span className="ml-2 font-medium text-[#065f46]">{msg}</span>}
      </span>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={authLoading}
          onClick={async () => {
            const ok = await resendVerificationEmail();
            setMsg(
              ok
                ? tr('验证邮件已重新发送', 'Verification email resent')
                : tr('发送失败，请稍后重试', 'Failed to send, please retry later'),
            );
          }}
          className="rounded border border-[#f59e0b]/40 bg-white px-2.5 py-1 text-[12px] font-medium text-[#92400e] hover:bg-[#fef3c7] disabled:opacity-50"
        >
          {tr('重发验证邮件', 'Resend email')}
        </button>
        <button
          type="button"
          disabled={authLoading}
          onClick={async () => {
            const verified = await refreshEmailVerification();
            setMsg(
              verified
                ? tr('验证成功！', 'Verified!')
                : tr('尚未检测到验证状态，请先点击邮件链接', 'Still unverified—please click the link in your email first'),
            );
          }}
          className="rounded bg-[#d97706] px-2.5 py-1 text-[12px] font-medium text-white hover:bg-[#b45309] disabled:opacity-50"
        >
          {tr('我已验证，刷新', 'I verified, refresh')}
        </button>
      </div>
    </div>
  );
}

function ShellRouter() {
  const { user, authReady } = useAuth();
  const { tr } = useI18n();
  const initial = parseRouteFromHash();
  const [view, setView] = useState<RouteView>(initial.view);
  const [isShareLink, setIsShareLink] = useState(initial.isShare);
  const [authModalOpen, setAuthModalOpen] = useState(initial.wantsLogin);
  const [catalogVersion, setCatalogVersion] = useState(0);

  // One-time cloud catalog hydration with silent fallback to built-in static libraries
  useEffect(() => {
    let active = true;
    void hydrateRuntimeCatalogFromCloud()
      .then((res) => {
        if (active && (res.cells > 0 || res.bms > 0 || res.components > 0)) {
          setCatalogVersion((v) => v + 1);
        }
      })
      .catch(() => {
        // Fallback silently to built-in static catalog
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseRouteFromHash();
      setIsShareLink(parsed.isShare);
      setView(parsed.view);
      if (parsed.wantsLogin && !user) {
        setAuthModalOpen(true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [user]);

  const navigateTo = (target: RouteView) => {
    setView(target);
    setIsShareLink(false);
    const hash = target === 'editor' ? '#/editor' : target === 'admin' ? '#/admin' : '#/';
    window.history.replaceState(null, '', hash);
  };

  const handleOpenAuth = () => {
    if (user) {
      navigateTo('editor');
      return;
    }
    setAuthModalOpen(true);
  };

  const handleBackToHome = () => navigateTo('landing');
  const handleOpenAdmin = () => navigateTo('admin');

  if (isShareLink && view === 'editor') {
    return <App key={`share-${catalogVersion}`} onBackToHome={handleBackToHome} />;
  }

  if (!authReady && (view === 'editor' || view === 'admin')) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#f6f8fb] text-[#475569]">
        <div className="text-[14px] font-medium">
          {tr('正在验证登录状态...', 'Checking session...')}
        </div>
      </div>
    );
  }

  if (view === 'admin' && user) {
    return (
      <AdminConsole
        onBackToEditor={() => navigateTo('editor')}
        onBackToHome={handleBackToHome}
      />
    );
  }

  if (view === 'editor' && user) {
    return (
      <div className="flex h-full w-full flex-col overflow-hidden">
        <EmailVerificationBanner />
        <div className="min-h-0 flex-1 overflow-hidden">
          <App
            key={`editor-${catalogVersion}`}
            onBackToHome={handleBackToHome}
            onOpenAdmin={handleOpenAdmin}
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <LandingPage
        onOpenAuth={handleOpenAuth}
        onEnterEditor={() => {
          if (user) navigateTo('editor');
          else setAuthModalOpen(true);
        }}
      />
      <AuthModal
        open={authModalOpen || ((view === 'editor' || view === 'admin') && authReady && !user)}
        onClose={() => {
          setAuthModalOpen(false);
          if ((view === 'editor' || view === 'admin') && !user) {
            navigateTo('landing');
          }
        }}
        onSuccess={() => {
          setAuthModalOpen(false);
          navigateTo(view === 'admin' ? 'admin' : 'editor');
        }}
      />
    </>
  );
}

export default function AppShell() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <AuthProvider>
          <ShellRouter />
        </AuthProvider>
      </I18nProvider>
    </ErrorBoundary>
  );
}
