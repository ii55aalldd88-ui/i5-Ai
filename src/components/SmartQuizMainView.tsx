import { useMemo, useState } from 'react';
import {
  Shuffle,
  Sparkles,
  Trash2,
  ClipboardCheck,
  AlertCircle,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from 'lucide-react';
import type {
  AiPreferences,
  MistakeRecord,
  QuestionSourceType,
  QuizQuestion,
} from '../types';
import { dedupeQuestions, formatArabicDate, makeId, seededShuffle } from '../lib/arabic';
import { generateBulkQuiz } from '../lib/api';

interface SmartQuizMainViewProps {
  allQuestions: QuizQuestion[];
  mistakes: MistakeRecord[];
  bookletDigest: string;
  aiPrefs: AiPreferences;
  initialSource?: 'all' | QuestionSourceType;
  onRecordMistake: (q: QuizQuestion, selectedIndex: number) => void;
  onDeleteMistake: (id: string) => void;
  onClearAllMistakes: () => void;
  onAddGeneratedQuestions: (qs: QuizQuestion[]) => void;
  onNotify: (kind: 'success' | 'error', message: string) => void;
}

export function SmartQuizMainView({
  allQuestions,
  mistakes,
  bookletDigest,
  aiPrefs,
  initialSource = 'all',
  onRecordMistake,
  onDeleteMistake,
  onClearAllMistakes,
  onAddGeneratedQuestions,
  onNotify,
}: SmartQuizMainViewProps) {
  const [subView, setSubView] = useState<'quiz' | 'mistakes'>('quiz');
  const [sourceFilter, setSourceFilter] = useState<'all' | QuestionSourceType>(initialSource);
  const [seed, setSeed] = useState<number>(() => Date.now() & 0xffff);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [generating, setGenerating] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const dedupedBank = useMemo(() => dedupeQuestions(allQuestions), [allQuestions]);

  const counts = useMemo(
    () => ({
      all: dedupedBank.length,
      tajmiat: dedupedBank.filter((q) => q.source === 'tajmiat').length,
      chapter: dedupedBank.filter((q) => q.source === 'chapter').length,
      telegram_library: dedupedBank.filter((q) => q.source === 'telegram_library').length,
    }),
    [dedupedBank]
  );

  const quizDeck = useMemo(() => {
    const filtered =
      sourceFilter === 'all'
        ? dedupedBank
        : dedupedBank.filter((q) => q.source === sourceFilter);
    return seededShuffle(filtered, seed);
  }, [dedupedBank, sourceFilter, seed]);

  const safeIdx = Math.min(currentIdx, Math.max(quizDeck.length - 1, 0));
  const currentQ = quizDeck[safeIdx] || null;
  const selected = currentQ ? answers[currentQ.id] : undefined;
  const isAnswered = selected !== undefined;
  const isCorrect = currentQ && selected === currentQ.correctIndex;

  async function handleGenerateMore() {
    if (!bookletDigest.trim()) {
      onNotify('error', 'أضف محتوى في المادة الرئيسية أو تيليجرام أولاً لتوليد أسئلة جديدة.');
      return;
    }
    setGenerating(true);
    try {
      const res = await generateBulkQuiz(
        {
          bookletContext: bookletDigest,
          existingStems: dedupedBank.map((q) => q.question),
          count: 8,
        },
        aiPrefs
      );
      const created: QuizQuestion[] = (res.questions || []).map((item) => ({
        id: makeId(),
        topic: item.topic || 'أسئلة مولّدة',
        source: 'chapter',
        sourceLabel: 'توليد ذكي',
        question: item.question,
        options: item.options || [],
        correctIndex: Math.min(Math.max(Number(item.correctIndex) || 0, 0), 3),
        explanation: item.explanation || '',
        quickRule: item.quickRule || '',
        trap: item.trap || '',
        createdAt: Date.now(),
      }));
      if (created.length === 0) {
        onNotify('error', 'لم يتم توليد أسئلة جديدة، حاول مرة أخرى.');
      } else {
        onAddGeneratedQuestions(created);
        onNotify('success', `تم توليد وإضافة ${created.length} سؤال جديد إلى البنك الموحّد.`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر توليد الأسئلة.');
    } finally {
      setGenerating(false);
    }
  }

  function handleSelectOption(optIdx: number) {
    if (!currentQ || isAnswered) return;
    setAnswers((prev) => ({ ...prev, [currentQ.id]: optIdx }));
    if (optIdx !== currentQ.correctIndex) {
      onRecordMistake(currentQ, optIdx);
    }
  }

  function handleReshuffle() {
    setSeed((s) => (s + 137) & 0xfffffff);
    setCurrentIdx(0);
    setAnswers({});
  }

  const sessionCorrectCount = quizDeck.filter(
    (q) => answers[q.id] !== undefined && answers[q.id] === q.correctIndex
  ).length;
  const sessionAnsweredCount = quizDeck.filter((q) => answers[q.id] !== undefined).length;

  return (
    <div className="space-y-5 rf-animate-in">
      {/* التبديل بين الاختبار وبنك الأخطاء */}
      <div className="rafeeq-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            className="inline-flex rounded-2xl p-1 border"
            style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'quiz'}
              onClick={() => setSubView('quiz')}
              className={`rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap min-h-[38px] ${
                subView === 'quiz'
                  ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                  : 'text-[var(--rf-muted)]'
              }`}
            >
              الاختبار الذكي · <span className="tabular-nums">{counts.all}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'mistakes'}
              onClick={() => setSubView('mistakes')}
              className={`rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap min-h-[38px] ${
                subView === 'mistakes'
                  ? 'bg-[var(--rf-card)] shadow-sm'
                  : 'text-[var(--rf-muted)]'
              }`}
              style={{ color: subView === 'mistakes' && mistakes.length > 0 ? 'var(--rf-danger)' : undefined }}
            >
              أخطائي · <span className="tabular-nums">{mistakes.length}</span>
            </button>
          </div>

          {subView === 'quiz' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReshuffle}
                className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap min-h-[40px]"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>خلط الأسئلة</span>
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerateMore}
                className="rafeeq-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap min-h-[40px]"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{generating ? 'جاري التوليد...' : 'توليد أسئلة جديدة'}</span>
              </button>
            </div>
          )}
        </div>

        {/* مرشحات المصدر */}
        {subView === 'quiz' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: `الكل (${counts.all})` },
                { id: 'chapter', label: `الشرح والاستنباطات (${counts.chapter})` },
                { id: 'tajmiat', label: `التجميعات (${counts.tajmiat})` },
                { id: 'telegram_library', label: `تيليجرام المنظّم (${counts.telegram_library})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setSourceFilter(f.id);
                  setCurrentIdx(0);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 tabular-nums min-h-[36px] ${
                  sourceFilter === f.id ? 'rafeeq-btn-primary' : 'rafeeq-btn-soft'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* عرض الاختبار سؤالاً بسؤال */}
      {subView === 'quiz' && (
        <>
          {!currentQ ? (
            <div className="rafeeq-card p-10 text-center space-y-3">
              <ClipboardCheck className="mx-auto h-10 w-10 text-[var(--rf-muted)] opacity-70" />
              <h2 className="font-heading text-xl font-bold">البنك الموحّد فارغ حالياً</h2>
              <p className="text-sm text-[var(--rf-muted)] max-w-md mx-auto">
                أضف ملفات تيليجرام أو مادة دراسية من الضبط والإعدادات، وستتجمع جميع الأسئلة هنا منزوعة التكرار تلقائياً.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-bold text-[var(--rf-muted)] tabular-nums px-1">
                <span>
                  سؤال {safeIdx + 1} من {quizDeck.length}
                </span>
                <span>
                  نتيجة الجلسة: {sessionCorrectCount} / {sessionAnsweredCount}
                </span>
              </div>

              <article className="rafeeq-card p-5 sm:p-7 space-y-5">
                <div className="space-y-1.5">
                  <p className="text-xs text-[var(--rf-muted)]">
                    <span>{currentQ.topic || 'عام'}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {currentQ.source === 'tajmiat'
                        ? 'بنك التجميعات'
                        : currentQ.source === 'telegram_library'
                          ? 'تيليجرام المنظّم'
                          : 'الشرح المعياري'}
                    </span>
                  </p>
                  <h2 className="font-heading text-lg sm:text-xl font-bold leading-relaxed">
                    {currentQ.question}
                  </h2>
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  {currentQ.options.map((opt, oi) => {
                    let bg = 'var(--rf-surface)';
                    let bd = 'var(--rf-border)';
                    let clr = 'var(--rf-text)';
                    if (isAnswered) {
                      if (oi === currentQ.correctIndex) {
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
                        disabled={isAnswered}
                        onClick={() => handleSelectOption(oi)}
                        className="text-right rounded-2xl px-4 py-3 text-sm border transition-colors min-h-[48px] font-medium disabled:cursor-default"
                        style={{ backgroundColor: bg, borderColor: bd, color: clr }}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {isAnswered && (
                  <div
                    className="rounded-2xl p-4 border text-sm space-y-2"
                    style={{
                      backgroundColor: isCorrect ? 'var(--rf-success-soft)' : 'var(--rf-danger-soft)',
                      borderColor: isCorrect ? 'var(--rf-success-border)' : 'var(--rf-danger-border)',
                    }}
                  >
                    <p
                      className="font-heading text-sm font-bold"
                      style={{ color: isCorrect ? 'var(--rf-success)' : 'var(--rf-danger)' }}
                    >
                      {isCorrect ? 'إجابة صحيحة — ممتاز' : 'إجابة خاطئة — أُضيفت تلقائياً إلى أخطائي'}
                    </p>
                    {currentQ.explanation && <p className="leading-relaxed">{currentQ.explanation}</p>}
                    {currentQ.quickRule && (
                      <p className="text-xs">
                        <strong>القاعدة السريعة: </strong>
                        {currentQ.quickRule}
                      </p>
                    )}
                    {currentQ.trap && (
                      <p className="text-xs" style={{ color: 'var(--rf-warning)' }}>
                        <strong>فخ قياس: </strong>
                        {currentQ.trap}
                      </p>
                    )}
                  </div>
                )}
              </article>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={safeIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold min-h-[42px]"
                >
                  <ChevronRight className="h-4 w-4" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    setCurrentIdx(0);
                  }}
                  className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold min-h-[42px]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>إعادة المحاولة</span>
                </button>
                <button
                  type="button"
                  disabled={safeIdx >= quizDeck.length - 1}
                  onClick={() => setCurrentIdx((i) => Math.min(quizDeck.length - 1, i + 1))}
                  className="rafeeq-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold min-h-[42px]"
                >
                  <span>التالي</span>
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* عرض مستقل لبنك الأخطاء */}
      {subView === 'mistakes' && (
        <div className="space-y-4">
          {mistakes.length > 0 && (
            <div className="flex items-center justify-end gap-2">
              {confirmClearAll ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllMistakes();
                      setConfirmClearAll(false);
                    }}
                    className="rounded-xl px-3.5 py-2 text-xs font-bold text-white"
                    style={{ backgroundColor: '#B42318' }}
                  >
                    تأكيد مسح الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rafeeq-btn-soft rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    إلغاء
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>مسح جميع الأخطاء</span>
                </button>
              )}
            </div>
          )}

          {mistakes.length === 0 ? (
            <div className="rafeeq-card p-10 text-center space-y-2">
              <AlertCircle className="mx-auto h-9 w-9 text-[var(--rf-muted)] opacity-70" />
              <h2 className="font-heading text-lg font-bold">سجل الأخطاء نظيف تماماً</h2>
              <p className="text-sm text-[var(--rf-muted)]">
                أي سؤال تخطئ فيه أثناء الاختبار يُحفظ هنا تلقائياً لتتمكن من مراجعته وإتقانه.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {mistakes.map((m) => (
                <article key={m.id} className="rafeeq-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs text-[var(--rf-muted)] tabular-nums">
                        <span>{m.topic}</span>
                        <span aria-hidden="true"> · </span>
                        <span style={{ color: 'var(--rf-danger)' }}>تكرر الخطأ {m.wrongCount}×</span>
                        <span aria-hidden="true"> · </span>
                        <span>{formatArabicDate(m.lastWrongAt)}</span>
                      </p>
                      <h3 className="font-heading text-base font-bold leading-relaxed">
                        {m.question}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMistake(m.id)}
                      aria-label="حذف الخطأ"
                      className="rafeeq-btn-soft rounded-lg p-2 shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="text-sm font-bold" style={{ color: 'var(--rf-success)' }}>
                    الإجابة الصحيحة: {m.options[m.correctIndex]}
                  </p>
                  <p className="text-sm text-[var(--rf-muted)] leading-relaxed">{m.explanation}</p>
                  {m.quickRule && (
                    <p className="text-xs font-medium text-[var(--rf-accent)]">القاعدة: {m.quickRule}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
