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
