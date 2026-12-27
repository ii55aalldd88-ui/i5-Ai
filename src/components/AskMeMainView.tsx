import { useMemo, useRef, useState } from 'react';
import {
  Send,
  Lightbulb,
  Printer,
  Loader2,
  ExternalLink,
  Plus,
  Check,
  RotateCcw,
} from 'lucide-react';
import type {
  AiPreferences,
  AskMeMessage,
  Chapter,
  EnrichItem,
  QuizQuestion,
} from '../types';
import { askRafeeqQuestion, enrichAskMe } from '../lib/api';
import { makeId } from '../lib/arabic';
import { ArabicMarkdown } from './ArabicMarkdown';

interface AskMeMainViewProps {
  chapters: Chapter[];
  allQuestions: QuizQuestion[];
  messages: AskMeMessage[];
  aiPrefs: AiPreferences;
  onAddMessage: (msg: AskMeMessage) => void;
  onMarkEnrichAdded: (messageId: string, enrichId: string) => void;
  onAddToTajmiat: (item: EnrichItem) => void;
  onClearMessages: () => void;
  onExportPdf: () => void;
  onNotify: (kind: 'success' | 'error', message: string) => void;
}

export function AskMeMainView({
  chapters,
  allQuestions,
  messages,
  aiPrefs,
  onAddMessage,
  onMarkEnrichAdded,
  onAddToTajmiat,
  onClearMessages,
  onExportPdf,
  onNotify,
}: AskMeMainViewProps) {
  const [scope, setScope] = useState<string>('all');
  const [subTab, setSubTab] = useState<'drill' | 'chat'>('chat');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillSelected, setDrillSelected] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const scopeLabel =
    scope === 'all'
      ? 'كل الملزمة الموحدة + المصادر المعتمدة'
      : chapters.find((c) => c.id === scope)?.title || 'كل الملزمة الموحدة + المصادر المعتمدة';

  const bookletContext = useMemo(() => {
    const targetChapters = scope === 'all' ? chapters : chapters.filter((c) => c.id === scope);
    return targetChapters
      .map((ch) =>
        [
          `=== الباب: ${ch.title} ===`,
          ch.explanationMarkdown,
          ch.subtleties.map((s) => `${s.title}: ${s.subtleDetail}`).join('\n'),
          ch.comparisons.map((c) => `${c.issue}: ${c.itemA} مقابل ${c.itemB} (${c.decisiveDifference})`).join('\n'),
          ch.rawContent.slice(0, 8000),
        ]
          .filter(Boolean)
          .join('\n')
      )
      .join('\n\n')
      .slice(0, 65_000);
  }, [chapters, scope]);

  const drillQuestions = useMemo(() => {
    if (scope === 'all') return allQuestions;
    return allQuestions.filter((q) => q.chapterId === scope || q.source === 'tajmiat');
  }, [allQuestions, scope]);

  const activeDrillQ = drillQuestions[drillIdx % Math.max(drillQuestions.length, 1)] || null;

  async function handleSend(customPrompt?: string) {
    const q = (customPrompt ?? input).trim();
    if (!q || sending) return;
    setInput('');
    setSubTab('chat');

    const userMsg: AskMeMessage = {
      id: makeId(),
      role: 'user',
      text: q,
      createdAt: Date.now(),
    };
    onAddMessage(userMsg);
    setSending(true);

    try {
      const res = await askRafeeqQuestion(
        {
          question: q,
          bookletContext,
          scopeLabel,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        },
        aiPrefs
      );
      onAddMessage({
        id: makeId(),
        role: 'assistant',
        text: res.answer,
        sourceBadge: res.sourceBadge,
        citations: res.citations,
        createdAt: Date.now(),
      });
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر الحصول على إجابة.');
    } finally {
      setSending(false);
    }
  }

  async function handleEnrich() {
    if (enriching) return;
    setEnriching(true);
    setSubTab('chat');
    try {
      const res = await enrichAskMe(
        {
          topic: scopeLabel,
          bookletContext,
        },
        aiPrefs
      );
      const items: EnrichItem[] = (res.items || []).map((it) => ({
        ...it,
        id: makeId(),
        addedToTajmiat: false,
      }));
      if (items.length === 0) {
        onNotify('error', 'لم يتم العثور على مسائل إضافية في الوقت الحالي.');
      } else {
        onAddMessage({
          id: makeId(),
          role: 'assistant',
          text: 'مسائل دقيقة إضافية من المذهب الحنبلي ومصادر التراث غير مذكورة في الملزمة:',
          sourceBadge: 'approved',
          enrichItems: items,
          createdAt: Date.now(),
        });
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر جلب المسائل الإثرائية.');
    } finally {
      setEnriching(false);
    }
  }

  return (
    <div className="space-y-4 rf-animate-in">
      {/* شريط النطاق والتبويب الفرعي */}
      <div className="no-print rafeeq-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <select
            value={scope}
            onChange={(e) => {
              setScope(e.target.value);
              setDrillIdx(0);
              setDrillSelected(null);
            }}
            aria-label="نطاق البحث"
            className="rafeeq-input rounded-xl px-3.5 py-2 text-sm font-bold min-h-[42px] flex-1 min-w-[200px]"
          >
            <option value="all">كل الملزمة الموحدة + المصادر المعتمدة</option>
            {chapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                باب: {ch.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onExportPdf}
            className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap min-h-[40px]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>تنزيل كملف PDF</span>
          </button>
        </div>

        <div
          role="tablist"
          className="grid grid-cols-2 gap-1.5 rounded-2xl p-1 border max-w-md"
          style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'drill'}
            onClick={() => setSubTab('drill')}
            className={`rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap min-h-[38px] ${
              subTab === 'drill'
                ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                : 'text-[var(--rf-muted)]'
            }`}
          >
            غرفة التدريب التفاعلية
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'chat'}
            onClick={() => setSubTab('chat')}
            className={`rounded-xl px-3 py-2 text-xs font-bold whitespace-nowrap min-h-[38px] ${
              subTab === 'chat'
                ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                : 'text-[var(--rf-muted)]'
            }`}
          >
            التوضيحات والمحادثة المستمرة
          </button>
        </div>
      </div>

      {/* 1. غرفة التدريب التفاعلية */}
      {subTab === 'drill' && (
        <div className="space-y-4">
          {!activeDrillQ ? (
            <div className="rafeeq-card p-10 text-center space-y-2">
              <h2 className="font-heading text-lg font-bold">لا توجد أسئلة متاحة لهذا النطاق</h2>
              <p className="text-sm text-[var(--rf-muted)]">
                أضف مادة دراسية أو ملف تيليجرام ليتم سحب الأسئلة في غرفة التدريب مباشرة.
              </p>
            </div>
          ) : (
            <article className="rafeeq-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between text-xs text-[var(--rf-muted)] tabular-nums">
                <span>تدريب {(drillIdx % drillQuestions.length) + 1} من {drillQuestions.length}</span>
                <span>{activeDrillQ.topic}</span>
              </div>
              <h2 className="font-heading text-lg font-bold leading-relaxed">
                {activeDrillQ.question}
              </h2>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {activeDrillQ.options.map((opt, oi) => {
                  let bg = 'var(--rf-surface)';
                  let bd = 'var(--rf-border)';
                  let clr = 'var(--rf-text)';
                  if (drillSelected !== null) {
                    if (oi === activeDrillQ.correctIndex) {
                      bg = 'var(--rf-success-soft)';
                      bd = 'var(--rf-success-border)';
                      clr = 'var(--rf-success)';
                    } else if (oi === drillSelected) {
                      bg = 'var(--rf-danger-soft)';
                      bd = 'var(--rf-danger-border)';
                      clr = 'var(--rf-danger)';
                    }
                  }
                  return (
                    <button
                      key={oi}
                      type="button"
                      disabled={drillSelected !== null}
                      onClick={() => setDrillSelected(oi)}
                      className="text-right rounded-xl px-4 py-3 text-sm border min-h-[46px]"
                      style={{ backgroundColor: bg, borderColor: bd, color: clr }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              {drillSelected !== null && (
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--rf-border)' }}>
                  <p className="text-sm font-bold" style={{ color: drillSelected === activeDrillQ.correctIndex ? 'var(--rf-success)' : 'var(--rf-danger)' }}>
                    {drillSelected === activeDrillQ.correctIndex ? 'إجابة صحيحة' : 'إجابة غير دقيقة'}
                  </p>
                  <p className="text-sm leading-relaxed">{activeDrillQ.explanation}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {drillSelected !== activeDrillQ.correctIndex && (
                      <button
                        type="button"
                        onClick={() => {
                          void handleSend(
                            `وضّح لي سبب الخطأ في هذا السؤال بالتفصيل:\nالسؤال: ${activeDrillQ.question}\nإجابتي كانت: ${activeDrillQ.options[drillSelected]}\nالإجابة الصحيحة: ${activeDrillQ.options[activeDrillQ.correctIndex]}`
                          );
                        }}
                        className="rafeeq-btn-primary rounded-xl px-4 py-2 text-xs font-bold"
                      >
                        وضّح لي سبب الخطأ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDrillIdx((i) => i + 1);
                        setDrillSelected(null);
                      }}
                      className="rafeeq-btn-soft rounded-xl px-4 py-2 text-xs font-bold"
                    >
                      السؤال التالي
                    </button>
                  </div>
                </div>
              )}
            </article>
          )}
        </div>
      )}

      {/* 2. التوضيحات والمحادثة المستمرة */}
      {subTab === 'chat' && (
        <div className="space-y-4">
          <div className="space-y-3">
            {messages.length === 0 ? (
              <div className="rafeeq-card p-8 text-center space-y-2">
                <h2 className="font-heading text-lg font-bold">اسأل رفيق عن أي مسألة أو قيد فقهي</h2>
                <p className="text-sm text-[var(--rf-muted)] max-w-md mx-auto leading-relaxed">
                  يبحث رفيق أولاً داخل الملزمة الموحدة، وعند عدم وجود المسألة يرجع للمذهب الحنبلي ومصادر التراث المعتمدة، كما يمكنك الضغط على اللمبة الذكية 💡 لاستخراج مسائل دقيقة إضافية.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <article
                  key={m.id}
                  className={`rafeeq-card p-4 sm:p-5 space-y-3 ${
                    m.role === 'user' ? 'mr-0 sm:mr-10' : 'ml-0 sm:ml-6'
                  }`}
                  style={
                    m.role === 'user'
                      ? { backgroundColor: 'var(--rf-surface)' }
                      : undefined
                  }
                >
                  {m.role === 'assistant' && m.sourceBadge && (
                    <p
                      className="text-xs font-bold"
                      style={{
                        color: m.sourceBadge === 'chapter' ? 'var(--rf-accent)' : 'var(--rf-warning)',
                      }}
                    >
                      {m.sourceBadge === 'chapter'
                        ? 'المصدر: من الملزمة الموحدة'
                        : 'المصدر: مصادر معتمدة وتراث'}
                    </p>
                  )}

                  {m.role === 'user' ? (
                    <p className="text-sm font-medium whitespace-pre-wrap leading-relaxed">{m.text}</p>
                  ) : (
                    <ArabicMarkdown content={m.text} className="text-sm" />
                  )}

                  {m.citations && m.citations.length > 0 && (
                    <div className="pt-2 border-t flex flex-wrap gap-2" style={{ borderColor: 'var(--rf-border)' }}>
                      {m.citations.map((c, ci) => (
                        <a
                          key={ci}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs border hover:underline"
                          style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)', color: 'var(--rf-accent)' }}
                        >
                          <span className="truncate max-w-[200px]">{c.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}

                  {m.enrichItems && m.enrichItems.length > 0 && (
                    <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--rf-border)' }}>
                      {m.enrichItems.map((it) => (
                        <div
                          key={it.id}
                          className="rounded-xl p-4 border space-y-2 text-sm"
                          style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <h4 className="font-heading font-bold text-[var(--rf-accent)]">{it.title}</h4>
                            <span className="text-xs text-[var(--rf-muted)]">{it.sourceRef}</span>
                          </div>
                          <p className="leading-relaxed">{it.detail}</p>
                          <p className="text-xs text-[var(--rf-muted)]">الأهمية في قياس: {it.whyImportant}</p>
                          {it.mcq?.question && (
                            <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--rf-border)' }}>
                              <p className="font-bold text-xs">{it.mcq.question}</p>
                              <p className="text-xs" style={{ color: 'var(--rf-success)' }}>
                                الإجابة الصحيحة: {it.mcq.options[it.mcq.correctIndex]}
                              </p>
                              <button
                                type="button"
                                disabled={Boolean(it.addedToTajmiat)}
                                onClick={() => {
                                  onAddToTajmiat(it);
                                  onMarkEnrichAdded(m.id, it.id);
                                }}
                                className="rafeeq-btn-soft mt-1 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                              >
                                {it.addedToTajmiat ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-[var(--rf-success)]" />
                                    <span>أُضيف للتجميعات</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="h-3.5 w-3.5" />
                                    <span>إضافة للتجميعات</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
            <div ref={endRef} />
          </div>

          {/* مربع الإدخال + اللمبة الذكية */}
          <div className="no-print rafeeq-card p-3 sm:p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={enriching}
                onClick={handleEnrich}
                className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
              >
                {enriching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--rf-accent)]" />
                ) : (
                  <Lightbulb className="h-3.5 w-3.5 text-[var(--rf-accent)]" />
                )}
                <span>{enriching ? 'جاري البحث في التراث...' : 'اللمبة الذكية — مسائل دقيقة إضافية'}</span>
              </button>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={onClearMessages}
                  className="inline-flex items-center gap-1 text-xs text-[var(--rf-muted)] hover:text-[var(--rf-text)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>مسح المحادثة</span>
                </button>
              )}
            </div>

            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="اكتب سؤالك هنا... (Enter للإرسال)"
                className="rafeeq-input flex-1 rounded-xl p-3 text-sm leading-relaxed resize-none"
              />
              <button
                type="button"
                disabled={sending || !input.trim()}
                onClick={() => void handleSend()}
                aria-label="إرسال السؤال"
                className="rafeeq-btn-primary flex h-[48px] w-[48px] items-center justify-center rounded-xl shrink-0"
              >
                {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
