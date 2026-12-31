import { useState, useRef, useEffect } from 'react';
import { Cloud, CloudUpload, Globe, Home, LogOut, Settings, User as UserIcon } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';

interface AccountMenuProps {
  syncing?: boolean;
  onSyncAllLocal: () => void;
  onBackToHome?: () => void;
  onOpenAdmin?: () => void;
}

export function AccountMenu({ syncing, onSyncAllLocal, onBackToHome, onOpenAdmin }: AccountMenuProps) {
  const { user, profile, isAdmin, signOutUser } = useAuth();
  const { locale, toggleLocale, tr } = useI18n();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  if (!user) {
    return onBackToHome ? (
      <button
        type="button"
        onClick={onBackToHome}
        className="flex items-center gap-1.5 rounded-lg border border-(--border) bg-(--surface) px-2.5 py-1.5 text-[12.5px] font-medium text-(--ink-2) transition-colors hover:bg-(--muted-bg) hover:text-(--ink) whitespace-nowrap"
      >
        <Home className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{tr('官网', 'Home')}</span>
      </button>
    ) : null;
  }

  const displayName =
    profile?.displayName || user.displayName || user.email?.split('@')[0] || tr('用户', 'User');
  const initial = displayName.slice(0, 1).toUpperCase();
  const planMap: Record<'free' | 'pro' | 'enterprise', string> = {
    free: tr('免费体验版', 'Starter (Free)'),
    pro: tr('专业版', 'Pro Factory'),
    enterprise: tr('企业私有版', 'Enterprise'),
  };
  const planLabel = isAdmin ? tr('系统管理员', 'Administrator') : planMap[profile?.plan ?? 'free'];

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={tr('账号菜单', 'Account menu')}
        className="flex h-8 items-center gap-2 rounded-lg border border-(--border) bg-(--surface) pl-1 pr-2.5 text-[12.5px] font-medium text-(--ink) transition-colors hover:bg-(--muted-bg) whitespace-nowrap"
      >
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={displayName}
            referrerPolicy="no-referrer"
            className="h-6 w-6 rounded-md object-cover"
          />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-(--accent-soft) text-[11.5px] font-semibold text-(--accent)">
            {initial}
          </span>
        )}
        <span className="hidden max-w-[96px] truncate md:inline">{displayName}</span>
        {syncing && <Cloud className="h-3.5 w-3.5 text-(--accent)" aria-label={tr('云端同步中', 'Syncing')} />}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-64 rounded-xl border border-(--border) bg-(--surface) p-1.5 text-[12.5px] shadow-[0_12px_32px_rgba(15,23,42,0.16)]">
          <div className="border-b border-(--divider) px-3 py-2.5">
            <div className="flex items-center gap-2 font-semibold text-(--ink)">
              <UserIcon className="h-3.5 w-3.5 text-(--muted)" />
              <span className="truncate">{displayName}</span>
            </div>
            <div className="mt-0.5 truncate text-[11.5px] text-(--muted)">{user.email}</div>
            <div className="mt-1 text-[11.5px] font-medium text-(--accent)">{planLabel}</div>
          </div>

          <div className="py-1">
            {isAdmin && onOpenAdmin && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenAdmin();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-(--ink) transition-colors hover:bg-(--muted-bg)"
              >
                <Settings className="h-4 w-4 text-(--accent)" />
                <span>{tr('管理后台（物料与线索）', 'Admin console (Catalog & Leads)')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onSyncAllLocal();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-(--ink) transition-colors hover:bg-(--muted-bg)"
            >
              <CloudUpload className="h-4 w-4 text-(--accent)" />
              <span>{tr('同步全部本地工程上云', 'Sync all local projects')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                toggleLocale();
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-(--ink) transition-colors hover:bg-(--muted-bg)"
            >
              <span className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-(--muted)" />
                <span>{tr('界面语言', 'Language')}</span>
              </span>
              <span className="font-semibold text-(--accent)">
                {locale === 'zh' ? '中文 / EN' : 'EN / 中文'}
              </span>
            </button>
            {onBackToHome && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onBackToHome();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-(--ink) transition-colors hover:bg-(--muted-bg)"
              >
                <Home className="h-4 w-4 text-(--muted)" />
                <span>{tr('返回官网', 'Back to website')}</span>
              </button>
            )}
          </div>

          <div className="border-t border-(--divider) pt-1">
            <button
              type="button"
              onClick={async () => {
                setOpen(false);
                await signOutUser();
                onBackToHome?.();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-(--fail-strong) transition-colors hover:bg-(--fail-soft)"
            >
              <LogOut className="h-4 w-4" />
              <span>{tr('退出登录', 'Sign out')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
