import { useState } from 'react';
import { BookOpen, Plus, Pin, Printer, Lightbulb } from 'lucide-react';
import type { Chapter, StageKey } from '../types';
import { ArabicMarkdown } from './ArabicMarkdown';
import { PreparationProgressBanner } from './FeedbackChrome';

interface ExplanationMainViewProps {
  chapters: Chapter[];
  activeChapter: Chapter | null;
  onSelectChapter: (id: string) => void;
  onTogglePin: (id: string) => void;
  onAddNewChapter: () => void;
  onRetryStage: (chapterId: string, fromStage: StageKey) => void;
  onExportPdf: () => void;
}

export function ExplanationMainView({
  chapters,
  activeChapter,
  onSelectChapter,
  onTogglePin,
  onAddNewChapter,
  onRetryStage,
  onExportPdf,
}: ExplanationMainViewProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});

  if (chapters.length === 0 || !activeChapter) {
    return (
      <div className="rafeeq-card p-10 text-center space-y-4 rf-animate-in">
        <BookOpen className="mx-auto h-10 w-10 text-[var(--rf-muted)] opacity-70" />
        <h1 className="font-heading text-xl font-bold">لا توجد أبواب مضافة بعد</h1>
        <p className="text-sm text-[var(--rf-muted)] max-w-md mx-auto leading-relaxed">
          أضف محاضرة أو ملزمة أو نصاً من قسم «المادة الرئيسية» في الضبط والإعدادات ليبدأ رفيق بإعداد الشرح العلمي الصافي والاستنباطات الذكية والشرائح.
        </p>
        <button
          type="button"
          onClick={onAddNewChapter}
          className="rafeeq-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold"
        >
          <Plus className="h-4 w-4" />
          <span>إضافة باب جديد</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 rf-animate-in">
      {/* شريط اختيار الباب والأدوات */}
      <div className="no-print rafeeq-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[200px]">
          <select
            value={activeChapter.id}
            onChange={(e) => onSelectChapter(e.target.value)}
            aria-label="اختيار الباب"
            className="rafeeq-input rounded-xl px-3.5 py-2 text-sm font-bold min-h-[42px] max-w-full"
          >
            {chapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.pinned ? '★ ' : ''}
                {ch.title}
              </option>
            ))}
          </select>

          {activeChapter.mediaPurgedNotice && (
            <span className="text-xs font-medium text-[var(--rf-success)]">
              تم تفريغ وحذف الملف الصوتي الثقيل بأمان
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onTogglePin(activeChapter.id)}
            className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Pin className="h-3.5 w-3.5" />
            <span>{activeChapter.pinned ? 'مثبّت في المكتبة' : 'تثبيت في المكتبة'}</span>
          </button>

          <button
            type="button"
            onClick={onExportPdf}
            className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>تنزيل كملف PDF</span>
          </button>

          <button
            type="button"
            onClick={onAddNewChapter}
            className="rafeeq-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>باب جديد</span>
          </button>
        </div>
      </div>

      {/* شريط تقدم المراحل الخمس */}
      <PreparationProgressBanner chapter={activeChapter} onRetry={onRetryStage} />

      {/* 1. الشرح العلمي الصافي */}
      <section className="rafeeq-card p-5 sm:p-6 space-y-5">
        <div className="border-b pb-3" style={{ borderColor: 'var(--rf-border)' }}>
          <h2 className="font-heading text-xl font-extrabold text-[var(--rf-accent)]">
            الشرح العلمي الصافي
          </h2>
          <p className="text-xs text-[var(--rf-muted)] mt-1">
            المعيار 100% للمادة الأصلية · {activeChapter.title}
          </p>
        </div>

        {activeChapter.definitions.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="font-heading text-base font-bold">التعريفات والقيود الدقيقة</h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {activeChapter.definitions.map((d, i) => (
                <div
                  key={i}
                  className="rounded-2xl p-4 border space-y-1.5"
                  style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                >
                  <h4 className="font-heading text-sm font-bold text-[var(--rf-accent)]">{d.term}</h4>
                  <p className="text-sm leading-relaxed">{d.definition}</p>
                  {d.constraint && (
                    <p className="text-xs pt-1 text-[var(--rf-muted)]">
                      <strong className="text-[var(--rf-text)]">القيد المحترز: </strong>
                      {d.constraint}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeChapter.explanationMarkdown ? (
          <ArabicMarkdown content={activeChapter.explanationMarkdown} />
        ) : (
          <p className="text-sm text-[var(--rf-muted)]">
            جاري إعداد الشرح العلمي لهذا الباب...
          </p>
        )}
      </section>

      {/* 2. الاستنباطات الذكية العميقة */}
      {activeChapter.deductions.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-[var(--rf-accent)]" />
            <h2 className="font-heading text-xl font-extrabold text-[var(--rf-text)]">
              الاستنباطات الذكية العميقة ({activeChapter.deductions.length})
            </h2>
          </div>

          <div className="space-y-4">
            {activeChapter.deductions.map((ded, idx) => {
              const selected = answers[ded.id];
              const answered = selected !== undefined;
              const isCorrect = selected === ded.mcq?.correctIndex;

              return (
                <article key={ded.id || idx} className="rafeeq-card p-5 space-y-4">
                  <div>
                    <p className="text-xs font-bold text-[var(--rf-muted)] tabular-nums">
                      استنباط {idx + 1}
                    </p>
                    <h3 className="font-heading text-lg font-bold text-[var(--rf-accent)] mt-0.5">
                      {ded.title}
                    </h3>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-3 text-sm">
                    <div
                      className="rounded-xl p-3.5 border"
                      style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                    >
                      <p className="text-xs font-bold text-[var(--rf-muted)] mb-1">أصل القاعدتين</p>
                      <p className="leading-relaxed">{ded.ruleOrigin}</p>
                    </div>
                    <div
                      className="rounded-xl p-3.5 border"
                      style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                    >
                      <p className="text-xs font-bold text-[var(--rf-muted)] mb-1">الاستنباط الخفي</p>
                      <p className="leading-relaxed">{ded.compoundDeduction}</p>
                    </div>
                    <div
                      className="rounded-xl p-3.5 border"
                      style={{ backgroundColor: 'var(--rf-warning-soft)', borderColor: 'var(--rf-warning-border)' }}
                    >
                      <p className="text-xs font-bold mb-1" style={{ color: 'var(--rf-warning)' }}>
                        فخ قياس
                      </p>
                      <p className="leading-relaxed">{ded.qiyasTrap}</p>
                    </div>
                  </div>

                  {ded.mcq?.question && (
                    <div className="border-t pt-4 space-y-3" style={{ borderColor: 'var(--rf-border)' }}>
                      <p className="font-heading text-sm font-bold leading-relaxed">
                        سؤال سيناريو تطبيقي: {ded.mcq.question}
                      </p>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {ded.mcq.options.map((opt, oi) => {
                          let bg = 'var(--rf-surface)';
                          let bd = 'var(--rf-border)';
                          let clr = 'var(--rf-text)';
                          if (answered) {
                            if (oi === ded.mcq.correctIndex) {
                              bg = 'var(--rf-success-soft)';
                              bd = 'var(--rf-success-border)';
                              clr = 'var(--rf-success)';
                            } else if (oi === selected) {
                              bg = 'var(--rf-danger-soft)';
                              bd = 'var(--rf-danger-border)';
                              clr = 'var(--rf-danger)';
                            }
                          }
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() => setAnswers((prev) => ({ ...prev, [ded.id]: oi }))}
                              className="text-right rounded-xl px-3.5 py-2.5 text-sm border transition-colors min-h-[42px]"
                              style={{ backgroundColor: bg, borderColor: bd, color: clr }}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {answered && (
                        <div
                          className="rounded-xl p-3.5 border text-sm space-y-1"
                          style={{
                            backgroundColor: isCorrect ? 'var(--rf-success-soft)' : 'var(--rf-danger-soft)',
                            borderColor: isCorrect ? 'var(--rf-success-border)' : 'var(--rf-danger-border)',
                          }}
                        >
                          <p className="font-bold" style={{ color: isCorrect ? 'var(--rf-success)' : 'var(--rf-danger)' }}>
                            {isCorrect ? 'إجابة صحيحة' : 'إجابة غير دقيقة — راجع التعليل'}
                          </p>
                          <p>{ded.mcq.explanation}</p>
                          {ded.mcq.quickRule && (
                            <p className="text-xs text-[var(--rf-muted)]">القاعدة: {ded.mcq.quickRule}</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
