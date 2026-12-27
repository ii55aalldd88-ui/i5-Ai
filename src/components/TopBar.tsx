import { BookOpen, Settings, Loader2 } from 'lucide-react';
import type { AppMode, ThemeId } from '../types';
import { THEMES } from '../types';

interface TopBarProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  onGoHome: () => void;
  theme: ThemeId;
  onCycleTheme: () => void;
  isPreparingBackground: boolean;
}

export function TopBar({
  mode,
  onModeChange,
  onGoHome,
  theme,
  onCycleTheme,
  isPreparingBackground,
}: TopBarProps) {
  const activeTheme = THEMES.find((t) => t.id === theme) || THEMES[0];

  return (
    <header className="no-print rafeeq-header fixed top-0 inset-x-0 z-40 pt-safe">
      <div className="mx-auto max-w-6xl px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
        {/* يميناً: شعار رفيق */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-2 rounded-xl px-2 py-1.5 text-[var(--rf-text)] hover:bg-[var(--rf-surface)] transition-colors whitespace-nowrap shrink-0"
            aria-label="العودة إلى الرئيسية"
          >
            <span
              className="flex h-8 w-8 items-center justify-center rounded-xl shrink-0"
              style={{ backgroundColor: 'var(--rf-accent)', color: 'var(--rf-accent-ink)' }}
            >
              <BookOpen className="h-4.5 w-4.5" />
            </span>
            <span className="font-heading text-lg font-extrabold tracking-tight">رفيق</span>
          </button>

          {isPreparingBackground && (
            <span
              className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0"
              style={{ color: 'var(--rf-accent)' }}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>جاري التجهيز</span>
            </span>
          )}
        </div>

        {/* يساراً: زر الشكل وزر الضبط والإعدادات */}
        <div className="flex items-center gap-2 shrink-0 sm:order-3">
          <button
            type="button"
            onClick={onCycleTheme}
            className="rafeeq-btn-soft inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px]"
            title={`تغيير المظهر (الحالي: ${activeTheme.name})`}
          >
            <span
              className="h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
              style={{ backgroundColor: activeTheme.swatch }}
              aria-hidden="true"
            />
            <span>الشكل</span>
          </button>

          <button
            type="button"
            onClick={() => onModeChange(mode === 'settings' ? 'study' : 'settings')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px] ${
              mode === 'settings' ? 'rafeeq-btn-primary' : 'rafeeq-btn-soft'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="hidden xs:inline sm:inline">الضبط والإعدادات</span>
            <span className="xs:hidden sm:hidden">الضبط</span>
          </button>
        </div>

        {/* منتصفاً (وعلى الجوال صف كامل أسفل الشعار): محوّل الوضعين */}
        <div className="w-full sm:w-auto sm:order-2 flex items-center justify-center">
          <div
            role="tablist"
            aria-label="وضع التطبيق"
            className="inline-flex w-full sm:w-auto items-center gap-1 rounded-2xl p-1 border"
            style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'study'}
              onClick={() => onModeChange('study')}
              className={`flex-1 sm:flex-none rounded-xl px-4 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 min-h-[36px] transition-colors ${
                mode === 'study'
                  ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                  : 'text-[var(--rf-muted)] hover:text-[var(--rf-text)]'
              }`}
            >
              التعليم / الملزمة
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'free'}
              onClick={() => onModeChange('free')}
              className={`flex-1 sm:flex-none rounded-xl px-4 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 min-h-[36px] transition-colors ${
                mode === 'free'
                  ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                  : 'text-[var(--rf-muted)] hover:text-[var(--rf-text)]'
              }`}
            >
              رفيق الحر
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
