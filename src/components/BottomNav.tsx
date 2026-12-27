import { Send, BookOpen, Layers, ClipboardCheck, MessageSquareText } from 'lucide-react';
import type { StudyTab } from '../types';

interface BottomNavProps {
  activeTab: StudyTab;
  onSelectTab: (tab: StudyTab) => void;
  telegramBookletsCount: number;
  mistakesCount: number;
}

const TABS: Array<{ id: StudyTab; label: string; icon: typeof Send }> = [
  { id: 'telegram', label: 'تيليجرام', icon: Send },
  { id: 'explanation', label: 'الشرح', icon: BookOpen },
  { id: 'links_slides', label: 'الربط والشرائح', icon: Layers },
  { id: 'quiz', label: 'اختبرني', icon: ClipboardCheck },
  { id: 'ask_me', label: 'اسألني', icon: MessageSquareText },
];

export function BottomNav({
  activeTab,
  onSelectTab,
  telegramBookletsCount,
  mistakesCount,
}: BottomNavProps) {
  return (
    <nav
      aria-label="التبويبات الرئيسية"
      className="no-print rafeeq-nav fixed bottom-0 inset-x-0 z-40 pb-safe"
    >
      <div className="mx-auto max-w-4xl grid grid-cols-5 gap-1 px-1.5 sm:px-4 py-1.5">
        {TABS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          const showTelegramCount = id === 'telegram' && !isActive && telegramBookletsCount > 0;
          const showMistakesCount = id === 'quiz' && mistakesCount > 0;

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={isActive ? 'page' : undefined}
              className="relative flex flex-col items-center justify-center gap-1 rounded-2xl py-2 px-1 min-h-[54px] transition-colors"
              style={{
                backgroundColor: isActive ? 'var(--rf-accent-soft)' : 'transparent',
                color: isActive ? 'var(--rf-accent)' : 'var(--rf-muted)',
              }}
            >
              <div className="relative">
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.4 : 1.9} />
                {showTelegramCount && (
                  <span
                    className="tabular-nums absolute -top-2 -left-3 flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold"
                    style={{ backgroundColor: 'var(--rf-surface)', color: 'var(--rf-text)', border: '1px solid var(--rf-border)' }}
                  >
                    {telegramBookletsCount}
                  </span>
                )}
                {showMistakesCount && (
                  <span
                    className="tabular-nums absolute -top-2 -left-3 flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                    style={{ backgroundColor: '#B42318' }}
                  >
                    {mistakesCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
