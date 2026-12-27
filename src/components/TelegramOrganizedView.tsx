import { useMemo, useState } from 'react';
import {
  Search,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Trash2,
  ClipboardCheck,
  AlertTriangle,
  Printer,
  BookOpen,
} from 'lucide-react';
import type {
  AiPreferences,
  PendingReviewQuestion,
  QuizQuestion,
  TelegramBooklet,
} from '../types';
import { normalizeArabic } from '../lib/arabic';
import { ArabicMarkdown } from './ArabicMarkdown';
import { TelegramImportButton } from './TelegramImportButton';

interface TelegramOrganizedViewProps {
  booklets: TelegramBooklet[];
  tajmiat: QuizQuestion[];
  pendingReview: PendingReviewQuestion[];
  aiPrefs: AiPreferences;
  bookletDigest: string;
  onTelegramImported: (result: {
    sourceLabel: string;
    booklets: Array<{
      topic: string;
      summary: string;
      keyPoints: string[];
      definitions: Array<{ term: string; definition: string }>;
      markdown: string;
    }>;
    verifiedQuestions: Array<{
      topic: string;
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      quickRule: string;
      trap?: string;
    }>;
    flaggedQuestions: Array<{
      topic: string;
      question: string;
      options: string[];
      status: string;
      doubtReason: string;
      fiqhRuleNote: string;
    }>;
  }) => void;
  onDeleteBooklet: (id: string) => void;
  onDeletePending: (id: string) => void;
  onSolveInQuiz: () => void;
  onExportPdf: () => void;
  onNotify: (kind: 'success' | 'error', message: string) => void;
}

export function TelegramOrganizedView({
  booklets,
  tajmiat,
  pendingReview,
  aiPrefs,
  bookletDigest,
  onTelegramImported,
  onDeleteBooklet,
  onDeletePending,
  onSolveInQuiz,
  onExportPdf,
  onNotify,
}: TelegramOrganizedViewProps) {
  const [section, setSection] = useState<'tajmiat' | 'groups'>('tajmiat');
  const [search, setSearch] = useState('');
  const [topicFilter, setTopicFilter] = useState('all');
  const [showAllAnswers, setShowAllAnswers] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [selectedBookletId, setSelectedBookletId] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showPendingList, setShowPendingList] = useState(false);

  const existingTopics = useMemo(() => booklets.map((b) => b.topic), [booklets]);

  const questionTopics = useMemo(() => {
    const set = new Set<string>();
    tajmiat.forEach((q) => q.topic && set.add(q.topic));
    return Array.from(set);
  }, [tajmiat]);

  const filteredQuestions = useMemo(() => {
    const norm = normalizeArabic(search);
    return tajmiat.filter((q) => {
      if (topicFilter !== 'all' && q.topic !== topicFilter) return false;
      if (!norm) return true;
      return (
        normalizeArabic(q.question).includes(norm) ||
        normalizeArabic(q.topic).includes(norm) ||
        normalizeArabic(q.explanation).includes(norm)
      );
    });
  }, [tajmiat, topicFilter, search]);

  const filteredBooklets = useMemo(() => {
    const norm = normalizeArabic(search);
    return booklets.filter((b) => {
      if (!norm) return true;
      return (
        normalizeArabic(b.topic).includes(norm) ||
        normalizeArabic(b.summary).includes(norm) ||
        normalizeArabic(b.markdown).includes(norm)
      );
    });
  }, [booklets, search]);

  const activeBooklet =
    filteredBooklets.find((b) => b.id === selectedBookletId) || filteredBooklets[0] || null;

  function toggleCard(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-5 rf-animate-in">
      {/* البطاقة العلوية */}
      <div className="rafeeq-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-xl sm:text-2xl font-extrabold text-[var(--rf-text)]">
              ملف تيليجرام / التجميعات والقروبات المنظّمة
            </h1>
            <p className="mt-1 text-sm text-[var(--rf-muted)]">
              ارفع ملفات تيليجرام المُصدَّرة مباشرة (MP3، M4A، OGG، WAV، JSON، PDF، TXT) لفرزها وتدقيقها بلا تكرار.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <TelegramImportButton
              aiPrefs={aiPrefs}
              existingTopics={existingTopics}
              bookletDigest={bookletDigest}
              label="إضافة ملف تيليجرام"
              onImported={onTelegramImported}
              onError={(msg) => onNotify('error', msg)}
            />
            <button
              type="button"
              onClick={onExportPdf}
              className="rafeeq-btn-soft inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 min-h-[42px]"
            >
              <Printer className="h-4 w-4" />
              <span>تنزيل كملف PDF</span>
            </button>
          </div>
        </div>

        {/* مبدّل القسمين حصراً */}
        <div
          role="tablist"
          className="no-print grid grid-cols-2 gap-1.5 rounded-2xl p-1 border max-w-md"
          style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={section === 'tajmiat'}
            onClick={() => setSection('tajmiat')}
            className={`rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap min-h-[38px] transition-colors tabular-nums ${
              section === 'tajmiat'
                ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                : 'text-[var(--rf-muted)] hover:text-[var(--rf-text)]'
            }`}
          >
            التجميعات (الأسئلة) · {tajmiat.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'groups'}
            onClick={() => setSection('groups')}
            className={`rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap min-h-[38px] transition-colors tabular-nums ${
              section === 'groups'
                ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                : 'text-[var(--rf-muted)] hover:text-[var(--rf-text)]'
            }`}
          >
            القروبات (حسب الموضوع) · {booklets.length}
          </button>
        </div>
      </div>

      {/* قسم التجميعات (الأسئلة) */}
      {section === 'tajmiat' && (
        <div className="space-y-4">
          {pendingReview.length > 0 && (
            <div
              className="rounded-2xl border p-4 space-y-3"
              style={{
                backgroundColor: 'var(--rf-warning-soft)',
                borderColor: 'var(--rf-warning-border)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--rf-warning)' }}>
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="tabular-nums">
                    يوجد {pendingReview.length} سؤال معزول للمراجعة (مبتور أو أقل من 100% يقين)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPendingList((v) => !v)}
                  className="text-xs font-bold underline underline-offset-4"
                  style={{ color: 'var(--rf-warning)' }}
                >
                  {showPendingList ? 'إخفاء القائمة' : 'عرض الأسئلة المعزولة'}
                </button>
              </div>
              {showPendingList && (
                <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--rf-warning-border)' }}>
                  {pendingReview.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl p-3.5 border text-sm space-y-1.5"
                      style={{ backgroundColor: 'var(--rf-card)', borderColor: 'var(--rf-border)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold leading-snug">{p.question}</p>
                        <button
                          type="button"
                          onClick={() => onDeletePending(p.id)}
                          aria-label="حذف من المراجعة"
                          className="rounded-lg p-1.5 text-[var(--rf-muted)] hover:bg-[var(--rf-surface)] shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="text-xs text-[var(--rf-muted)]">
                        الحالة: {p.status === 'incomplete' ? 'مبتور' : p.status === 'wrong_answer' ? 'إجابة مشكوك بخطئها' : 'غير يقيني'} · سبب العزل: {p.doubtReason}
                      </p>
                      {p.fiqhRuleNote && (
                        <p className="text-xs font-medium text-[var(--rf-accent)]">
                          ملاحظة القاعدة: {p.fiqhRuleNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* شريط البحث والتصفية والإجراءات */}
          <div className="no-print flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rf-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث داخل التجميعات..."
                className="rafeeq-input w-full rounded-xl pr-10 pl-4 py-2.5 text-sm min-h-[42px]"
              />
            </div>

            {questionTopics.length > 0 && (
              <select
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                aria-label="تصفية حسب الموضوع"
                className="rafeeq-input rounded-xl px-3.5 py-2.5 text-sm min-h-[42px]"
              >
                <option value="all">جميع الموضوعات</option>
                {questionTopics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowAllAnswers((v) => !v)}
              className="rafeeq-btn-soft inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap shrink-0 min-h-[42px]"
            >
              {showAllAnswers ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              <span>{showAllAnswers ? 'إخفاء كل الإجابات' : 'إظهار كل الإجابات'}</span>
            </button>

            {tajmiat.length > 0 && (
              <button
                type="button"
                onClick={onSolveInQuiz}
                className="rafeeq-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap shrink-0 min-h-[42px]"
              >
                <ClipboardCheck className="h-4 w-4" />
                <span>حلّها في اختبرني</span>
              </button>
            )}
          </div>

          {filteredQuestions.length === 0 ? (
            <div className="rafeeq-card p-10 text-center space-y-3">
              <BookOpen className="mx-auto h-9 w-9 text-[var(--rf-muted)] opacity-70" />
              <h2 className="font-heading text-lg font-bold">لا توجد أسئلة تجميعات بعد</h2>
              <p className="text-sm text-[var(--rf-muted)] max-w-md mx-auto leading-relaxed">
                ابدأ برفع ملف تصدير تيليجرام (JSON، PDF، TXT، أو تسجيلات صوتية) باستخدام زر «إضافة ملف تيليجرام» بالأعلى ليُفرّغ ويدقّق تلقائياً.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredQuestions.map((q, idx) => {
                const isOpen = showAllAnswers || expandedIds.has(q.id);
                return (
                  <article key={q.id} className="rafeeq-card p-4 sm:p-5 space-y-3">
                    <button
                      type="button"
                      onClick={() => toggleCard(q.id)}
                      className="w-full text-right flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 flex-1 min-w-0">
                        <p className="text-xs text-[var(--rf-muted)]">
                          <span>سؤال {idx + 1}</span>
                          {q.topic && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{q.topic}</span>
                            </>
                          )}
                        </p>
                        <h3 className="font-heading text-base font-bold leading-relaxed text-[var(--rf-text)]">
                          {q.question}
                        </h3>
                      </div>
                      <span className="mt-1 text-[var(--rf-muted)] shrink-0">
                        {isOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                      </span>
                    </button>

                    <div className="grid sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oi) => {
                        const isCorrect = isOpen && oi === q.correctIndex;
                        return (
                          <div
                            key={oi}
                            className="rounded-xl px-3.5 py-2.5 text-sm border"
                            style={{
                              backgroundColor: isCorrect ? 'var(--rf-success-soft)' : 'var(--rf-surface)',
                              borderColor: isCorrect ? 'var(--rf-success-border)' : 'var(--rf-border)',
                              color: isCorrect ? 'var(--rf-success)' : 'var(--rf-text)',
                              fontWeight: isCorrect ? 700 : 400,
                            }}
                          >
                            {isCorrect ? '✓ ' : ''}
                            {opt}
                          </div>
                        );
                      })}
                    </div>

                    {isOpen && (
                      <div
                        className="rounded-xl p-3.5 border text-sm space-y-1.5"
                        style={{
                          backgroundColor: 'var(--rf-blockquote-bg)',
                          borderColor: 'var(--rf-blockquote-border)',
                        }}
                      >
                        <p>
                          <strong className="text-[var(--rf-accent)]">التعليل: </strong>
                          {q.explanation}
                        </p>
                        {q.quickRule && (
                          <p className="text-xs text-[var(--rf-muted)]">
                            <strong className="text-[var(--rf-text)]">القاعدة السريعة: </strong>
                            {q.quickRule}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* قسم القروبات (حسب الموضوع) */}
      {section === 'groups' && (
        <div className="space-y-4">
          <div className="no-print relative">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--rf-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث داخل الموضوعات والكتيبات..."
              className="rafeeq-input w-full rounded-xl pr-10 pl-4 py-2.5 text-sm min-h-[42px]"
            />
          </div>

          {filteredBooklets.length === 0 ? (
            <div className="rafeeq-card p-10 text-center space-y-3">
              <BookOpen className="mx-auto h-9 w-9 text-[var(--rf-muted)] opacity-70" />
              <h2 className="font-heading text-lg font-bold">لا توجد كتيبات موضوعات بعد</h2>
              <p className="text-sm text-[var(--rf-muted)] max-w-md mx-auto leading-relaxed">
                عند رفع ملفات تيليجرام، تُجمع الفوائد والملاحظات وتُدمج تلقائياً حسب الموضوع في كتيبات منظّمة بلا تكرار.
              </p>
            </div>
          ) : (
            <div className="grid lg:grid-cols-12 gap-4 items-start">
              {/* قائمة الموضوعات */}
              <div className="lg:col-span-4 space-y-2">
                {filteredBooklets.map((b) => {
                  const selected = activeBooklet?.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setSelectedBookletId(b.id);
                        setConfirmDeleteId(null);
                      }}
                      className="w-full text-right rounded-2xl p-3.5 border transition-colors"
                      style={{
                        backgroundColor: selected ? 'var(--rf-accent-soft)' : 'var(--rf-card)',
                        borderColor: selected ? 'var(--rf-accent)' : 'var(--rf-border)',
                      }}
                    >
                      <p className="font-heading text-sm font-bold text-[var(--rf-text)]">{b.topic}</p>
                      <p className="text-xs text-[var(--rf-muted)] mt-1 truncate">{b.sourceLabel}</p>
                    </button>
                  );
                })}
              </div>

              {/* عرض الكتيب المختار */}
              {activeBooklet && (
                <article className="lg:col-span-8 rafeeq-card p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--rf-border)' }}>
                    <div>
                      <h2 className="font-heading text-xl font-extrabold text-[var(--rf-accent)]">
                        {activeBooklet.topic}
                      </h2>
                      <p className="text-xs text-[var(--rf-muted)] mt-1">
                        المصدر: {activeBooklet.sourceLabel}
                      </p>
                    </div>
                    <div className="no-print flex items-center gap-2">
                      {confirmDeleteId === activeBooklet.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteBooklet(activeBooklet.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-xl px-3 py-1.5 text-xs font-bold text-white"
                            style={{ backgroundColor: '#B42318' }}
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rafeeq-btn-soft rounded-xl px-3 py-1.5 text-xs font-bold"
                          >
                            إلغاء
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(activeBooklet.id)}
                          className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {activeBooklet.summary && (
                    <p className="text-sm leading-relaxed text-[var(--rf-text)]">{activeBooklet.summary}</p>
                  )}

                  {activeBooklet.keyPoints.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="font-heading text-base font-bold">النقاط الرئيسية</h3>
                      <ul className="list-disc pr-5 space-y-1.5 text-sm leading-relaxed">
                        {activeBooklet.keyPoints.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeBooklet.definitions.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="font-heading text-base font-bold">بطاقات التعريفات</h3>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {activeBooklet.definitions.map((d, i) => (
                          <div
                            key={i}
                            className="rounded-xl p-3.5 border text-sm"
                            style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                          >
                            <p className="font-heading font-bold text-[var(--rf-accent)]">{d.term}</p>
                            <p className="mt-1 leading-relaxed">{d.definition}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeBooklet.markdown && (
                    <div className="border-t pt-4" style={{ borderColor: 'var(--rf-border)' }}>
                      <ArabicMarkdown content={activeBooklet.markdown} />
                    </div>
                  )}
                </article>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
