import { Globe } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

interface LanguageToggleProps {
  variant?: 'website' | 'studio';
  className?: string;
}

export function LanguageToggle({ variant = 'studio', className = '' }: LanguageToggleProps) {
  const { locale, toggleLocale, tr } = useI18n();

  const styles =
    variant === 'website'
      ? 'border border-[#cbd5e1] bg-white text-[#334155] hover:border-[#94a3b8] hover:text-[#0f172a]'
      : 'border border-(--border) bg-(--surface) text-(--ink-2) hover:bg-(--muted-bg) hover:text-(--ink)';

  return (
    <button
      type="button"
      onClick={toggleLocale}
      title={tr('切换到英文 (Switch to English)', 'Switch to Chinese (切换到中文)')}
      aria-label={tr('切换语言', 'Switch language')}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${styles} ${className}`}
    >
      <Globe className="h-3.5 w-3.5 shrink-0" />
      <span>{locale === 'zh' ? 'EN' : '中文'}</span>
    </button>
  );
}
