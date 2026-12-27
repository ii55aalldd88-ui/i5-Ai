import { useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Moon,
  Sun,
  Check,
  Upload,
  Trash2,
  RotateCcw,
  FileText,
  FileAudio,
  Printer,
  Cpu,
  ShieldCheck,
  Send,
  Loader2,
} from 'lucide-react';
import {
  AI_MODEL_OPTIONS,
  THEMES,
  STAGE_ORDER,
  type AiPreferences,
  type Chapter,
  type ChapterSourceMeta,
  type PreferredModelId,
  type PrintSelection,
  type TelegramSortMode,
  type ThemeId,
} from '../types';
import { extractHandout, extractMediaAndPurge } from '../lib/api';
import { formatFileSize, isAudioOrVideoFile, makeId } from '../lib/arabic';
import { deleteMediaBlob, saveMediaBlob } from '../lib/storage';
import { TelegramImportButton } from './TelegramImportButton';

interface QueueItem {
  id: string;
  file: File;
  status: 'queued' | 'uploading' | 'extracting' | 'done' | 'error';
  progress: number;
  extractedText?: string;
  error?: string;
  kind: 'media' | 'pdf' | 'image' | 'text';
  purged?: boolean;
}

interface SettingsPageProps {
  initialSection?: 'ai' | 'material' | 'telegram' | 'theme' | 'export';
  theme: ThemeId;
  onSelectTheme: (t: ThemeId) => void;
  aiPrefs: AiPreferences;
  onChangeAiPrefs: (next: AiPreferences) => void;
  chapters: Chapter[];
  existingTopics: string[];
  bookletDigest: string;
  stats: {
    readyChapters: number;
    slides: number;
    questions: number;
    mistakes: number;
    askMessages: number;
  };
  printSelection: PrintSelection;
  onChangePrintSelection: (next: PrintSelection) => void;
  onExportPdf: (sel?: PrintSelection) => void;
  onSaveChapterMaterial: (payload: {
    targetMode: 'new' | 'append';
    existingChapterId: string;
    title: string;
    combinedText: string;
    sources: ChapterSourceMeta[];
    hasMediaPurged: boolean;
  }) => void;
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
  onNotify: (kind: 'success' | 'error', msg: string) => void;
  onBack: () => void;
}

const CONCURRENCY_LIMIT = 2;

export function SettingsPage({
  initialSection = 'ai',
  theme,
  onSelectTheme,
  aiPrefs,
  onChangeAiPrefs,
  chapters,
  existingTopics,
  bookletDigest,
  stats,
  printSelection,
  onChangePrintSelection,
  onExportPdf,
  onSaveChapterMaterial,
  onTelegramImported,
  onNotify,
  onBack,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<'ai' | 'material' | 'telegram' | 'theme' | 'export'>(initialSection);

  // Material additions state
  const [targetMode, setTargetMode] = useState<'new' | 'append'>('new');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(chapters[0]?.id || '');
  const [chapterTitle, setChapterTitle] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isRunningQueue, setIsRunningQueue] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Telegram additions state
  const [tgMode, setTgMode] = useState<TelegramSortMode>('auto');
  const [tgSourceLabel, setTgSourceLabel] = useState('');
  const [tgStatus, setTgStatus] = useState('');

  const allPrintSelected =
    printSelection.telegram &&
    printSelection.explanation &&
    printSelection.linksSlides &&
    printSelection.askMe;

  function detectKind(file: File): 'media' | 'pdf' | 'image' | 'text' {
    if (isAudioOrVideoFile(file)) return 'media';
    const lower = file.name.toLowerCase();
    if (file.type.startsWith('image/') || /\.(png|jpg|jpeg|webp)$/.test(lower)) return 'image';
    if (file.type === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
    return 'text';
  }

  function addFilesToQueue(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const newItems: QueueItem[] = incoming.map((file) => {
      const id = makeId();
      // Save raw binary directly in IndexedDB without Base64
      void saveMediaBlob(id, file, { name: file.name, type: file.type, size: file.size });
      return {
        id,
        file,
        status: 'queued',
        progress: 0,
        kind: detectKind(file),
      };
    });

    setQueue((prev) => {
      const updated = [...prev, ...newItems];
      void runQueue(updated);
      return updated;
    });
  }

  async function processSingleItem(item: QueueItem) {
    setQueue((prev) =>
      prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', progress: 30, error: undefined } : q))
    );
    try {
      let text = '';
      let purged = false;

      if (item.kind === 'media') {
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'extracting', progress: 65 } : q))
        );
        const res = await extractMediaAndPurge(item.file, aiPrefs);
        text = res.text || '';
        purged = Boolean(res.purged);
      } else if (item.kind === 'text') {
        text = (await item.file.text()).trim();
      } else {
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'extracting', progress: 65 } : q))
        );
        const res = await extractHandout(item.file, aiPrefs);
        text = res.text || '';
      }

      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: 'done', progress: 100, extractedText: text, purged } : q
        )
      );
    } catch (err) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                status: 'error',
                progress: 0,
                error: err instanceof Error ? err.message : 'فشل استخراج الملف.',
              }
            : q
        )
      );
    }
  }

  async function runQueue(currentQueue: QueueItem[]) {
    if (isRunningQueue) return;
    const pending = currentQueue.filter((i) => i.status === 'queued');
    if (pending.length === 0) return;

    setIsRunningQueue(true);
    try {
      const work = [...pending];
      const workers = Array.from({ length: Math.min(CONCURRENCY_LIMIT, work.length) }, async () => {
        while (work.length > 0) {
          const next = work.shift();
          if (next) {
            await processSingleItem(next);
          }
        }
      });
      await Promise.all(workers);
    } finally {
      setIsRunningQueue(false);
    }
  }

  function retryItem(id: string) {
    const target = queue.find((q) => q.id === id);
    if (!target) return;
    void processSingleItem(target);
  }

  function removeItem(id: string) {
    setQueue((prev) => prev.filter((q) => q.id !== id));
    void deleteMediaBlob(id);
  }

  function handleSaveMaterial() {
    const readyTexts = queue
      .filter((q) => q.status === 'done' && q.extractedText?.trim())
      .map((q) => `--- مصدر: ${q.file.name} ---\n${q.extractedText!.trim()}`);

    if (pastedText.trim()) {
      readyTexts.push(`--- نص مضاف يدوياً ---\n${pastedText.trim()}`);
    }

    const combinedText = readyTexts.join('\n\n').trim();
    if (combinedText.length < 15) {
      onNotify('error', 'أضف ملفاً واحداً مكتمل التفريغ أو الصق نصاً لا يقل عن 15 حرفاً.');
      return;
    }

    if (targetMode === 'new' && !chapterTitle.trim()) {
      onNotify('error', 'اكتب عنوان الباب الجديد قبل الحفظ.');
      return;
    }

    if (targetMode === 'append' && !selectedChapterId) {
      onNotify('error', 'اختر الباب المراد الإلحاق به.');
      return;
    }

    const sources: ChapterSourceMeta[] = queue
      .filter((q) => q.status === 'done')
      .map((q) => ({
        id: q.id,
        fileName: q.file.name,
        mimeType: q.file.type || 'application/octet-stream',
        size: q.file.size,
        kind: q.kind,
        purged: q.purged,
        addedAt: Date.now(),
      }));

    if (pastedText.trim()) {
      sources.push({
        id: makeId(),
        fileName: 'نص ملصق',
        mimeType: 'text/plain',
        size: pastedText.length,
        kind: 'pasted',
        addedAt: Date.now(),
      });
    }

    const hasMediaPurged = queue.some((q) => q.status === 'done' && q.kind === 'media' && q.purged);

    onSaveChapterMaterial({
      targetMode,
      existingChapterId: selectedChapterId,
      title: chapterTitle.trim(),
      combinedText,
      sources,
      hasMediaPurged,
    });

    setQueue([]);
    setPastedText('');
    setChapterTitle('');
  }

  const tabs: Array<{ id: typeof activeTab; label: string }> = [
    { id: 'ai', label: 'النماذج والذكاء' },
    { id: 'material', label: 'المادة الرئيسية' },
    { id: 'telegram', label: 'ملفات تيليجرام' },
    { id: 'theme', label: 'المظهر' },
    { id: 'export', label: 'المكتبة وPDF' },
  ];

  const readyChaptersCount = chapters.filter((ch) =>
    STAGE_ORDER.every((k) => ch.stageStatus[k] === 'done')
  ).length;

  return (
    <div className="no-print mx-auto max-w-4xl space-y-5 rf-animate-in">
      {/* رأس الصفحة */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-extrabold text-[var(--rf-text)]">
            الضبط والإعدادات
          </h1>
          <p className="mt-1 text-sm text-[var(--rf-muted)]">
            إدارة نماذج الذكاء الاصطناعي، إضافة المواد وملفات تيليجرام، المظهر، وتصدير PDF الانتقائي.
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="rafeeq-btn-soft inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold whitespace-nowrap shrink-0"
        >
          <ArrowRight className="h-4 w-4" />
          <span>العودة للملزمة</span>
        </button>
      </div>

      {/* تبويبات الإعدادات الفرعية */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto rounded-2xl p-1.5 border"
        style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[38px] transition-colors ${
                isActive
                  ? 'bg-[var(--rf-card)] text-[var(--rf-accent)] shadow-sm'
                  : 'text-[var(--rf-muted)] hover:text-[var(--rf-text)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. النماذج والذكاء الاصطناعي */}
      {activeTab === 'ai' && (
        <section className="rafeeq-card p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-2xl shrink-0"
              style={{ backgroundColor: 'var(--rf-accent-soft)', color: 'var(--rf-accent)' }}
            >
              <Cpu className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-heading text-lg font-bold">مرونة نماذج الذكاء الاصطناعي</h2>
              <p className="text-sm text-[var(--rf-muted)] leading-relaxed">
                اختر النموذج المفضّل لتشغيل الشرح والتلخيص والاختبارات، مع تفعيل التبديل التلقائي لتجنب توقف الخدمة عند ضغط الحصة.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="rf-model-select" className="block text-sm font-bold">
              النموذج النشط للتحليل والمحادثة
            </label>
            <select
              id="rf-model-select"
              value={aiPrefs.preferredModel}
              onChange={(e) =>
                onChangeAiPrefs({
                  ...aiPrefs,
                  preferredModel: e.target.value as PreferredModelId,
                })
              }
              className="rafeeq-input w-full rounded-xl px-4 py-3 text-sm font-medium min-h-[46px]"
            >
              {AI_MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-[var(--rf-muted)]">
              {AI_MODEL_OPTIONS.find((o) => o.id === aiPrefs.preferredModel)?.hint}
            </p>
          </div>

          <label
            className="flex items-start gap-3 rounded-2xl p-4 border cursor-pointer"
            style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
          >
            <input
              type="checkbox"
              checked={aiPrefs.autoFallback}
              onChange={(e) =>
                onChangeAiPrefs({
                  ...aiPrefs,
                  autoFallback: e.target.checked,
                })
              }
              className="mt-1 h-4 w-4 accent-[var(--rf-accent)]"
            />
            <div>
              <p className="text-sm font-bold">التبديل الاحتياطي التلقائي بين النماذج</p>
              <p className="text-xs text-[var(--rf-muted)] mt-0.5 leading-relaxed">
                عند حدوث خطأ حصة أو بطء في النموذج المختار، ينتقل الخادم تلقائياً إلى النماذج البديلة لضمان استمرار العمل بدون انقطاع.
              </p>
            </div>
          </label>

          <div
            className="flex items-start gap-3 rounded-2xl p-4 border text-sm"
            style={{
              backgroundColor: 'var(--rf-blockquote-bg)',
              borderColor: 'var(--rf-blockquote-border)',
            }}
          >
            <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5 text-[var(--rf-accent)]" />
            <div className="space-y-1">
              <p className="font-bold">إدارة مفتاح الباقة المفتوحة (Pay-as-you-go)</p>
              <p className="text-xs leading-relaxed text-[var(--rf-muted)]">
                لحماية مفتاحك، لا يطلب التطبيق إدخال مفاتيح API داخل المتصفح. يمكنك ربط مفتاحك المدفوع حسب الاستهلاك أو تغييره في أي وقت من لوحة <strong className="text-[var(--rf-text)]">Settings &gt; Secrets</strong> بالمنصة، ويُستخدم التحويل الصوتي في «رفيق الحر» عبر نموذج الصوت <span dir="ltr" className="inline-block font-medium">gemini-3.8-flash-lite-tts</span>.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 2. إضافة المادة الرئيسية */}
      {activeTab === 'material' && (
        <section className="rafeeq-card p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-heading text-lg font-bold">1. المادة (المحتوى الرئيسي)</h2>
            <p className="text-sm text-[var(--rf-muted)] mt-1">
              أضف محاضرات صوتية أو مرئية (حتى 160MB)، ملفات PDF، صور، أو نصوص، وسيتولى رفيق تفريغها وإعداد المراحل الخمس في الخلفية.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTargetMode('new')}
              className={`rounded-xl px-4 py-2.5 text-sm font-bold border min-h-[42px] ${
                targetMode === 'new' ? 'rafeeq-btn-primary' : 'rafeeq-btn-soft'
              }`}
            >
              باب جديد
            </button>
            <button
              type="button"
              disabled={chapters.length === 0}
              onClick={() => {
                setTargetMode('append');
                if (!selectedChapterId && chapters[0]) setSelectedChapterId(chapters[0].id);
              }}
              className={`rounded-xl px-4 py-2.5 text-sm font-bold border min-h-[42px] ${
                targetMode === 'append' ? 'rafeeq-btn-primary' : 'rafeeq-btn-soft'
              }`}
            >
              الإلحاق بباب موجود
            </button>
          </div>

          {targetMode === 'new' ? (
            <div className="space-y-1.5">
              <label htmlFor="rf-chapter-title" className="block text-sm font-bold">
                عنوان الباب الجديد
              </label>
              <input
                id="rf-chapter-title"
                type="text"
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                placeholder="مثال: باب البيوع والشروط الفقهية"
                className="rafeeq-input w-full rounded-xl px-4 py-3 text-sm min-h-[46px]"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="rf-existing-chapter" className="block text-sm font-bold">
                اختر الباب
              </label>
              <select
                id="rf-existing-chapter"
                value={selectedChapterId}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                className="rafeeq-input w-full rounded-xl px-4 py-3 text-sm min-h-[46px]"
              >
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* منطقة السحب والإفلات */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                addFilesToQueue(e.dataTransfer.files);
              }
            }}
            className="rounded-2xl border-2 border-dashed p-6 text-center transition-colors"
            style={{
              backgroundColor: isDragging ? 'var(--rf-accent-soft)' : 'var(--rf-surface)',
              borderColor: isDragging ? 'var(--rf-accent)' : 'var(--rf-border)',
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/*,video/*,.pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  addFilesToQueue(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <Upload className="mx-auto h-7 w-7 text-[var(--rf-accent)] mb-2" />
            <p className="text-sm font-bold">اسحب الملفات هنا أو اخترها من جهازك</p>
            <p className="text-xs text-[var(--rf-muted)] mt-1">
              صوتيات وفيديو (حتى 160MB) · PDF · صور · TXT/MD — تُحفظ النسخة الثنائية الخام محلياً في المتصفح
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rafeeq-btn-soft mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>اختيار ملفات متعددة</span>
            </button>
          </div>

          {/* طابور الرفع المتوازي */}
          {queue.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[var(--rf-muted)]">
                <span>طابور المعالجة المتوازي (بحد أقصى ملفان معاً)</span>
                <span className="tabular-nums">
                  {queue.filter((q) => q.status === 'done').length} / {queue.length} جاهز
                </span>
              </div>
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border p-3 space-y-2"
                  style={{ backgroundColor: 'var(--rf-card)', borderColor: 'var(--rf-border)' }}
                >
                  <div className="flex items-center gap-2.5">
                    {item.kind === 'media' ? (
                      <FileAudio className="h-4 w-4 text-[var(--rf-accent)] shrink-0" />
                    ) : (
                      <FileText className="h-4 w-4 text-[var(--rf-accent)] shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold truncate">{item.file.name}</p>
                      <p className="text-[11px] text-[var(--rf-muted)] tabular-nums">
                        {formatFileSize(item.file.size)} ·{' '}
                        {item.status === 'queued'
                          ? 'في الانتظار'
                          : item.status === 'uploading'
                            ? 'جاري الرفع'
                            : item.status === 'extracting'
                              ? 'جاري التفريغ والاستخراج'
                              : item.status === 'done'
                                ? item.purged
                                  ? 'مكتمل (تم تفريغ وحذف الوسائط المؤقتة)'
                                  : 'مكتمل'
                                : 'تعذّرت المعالجة'}
                      </p>
                    </div>
                    {item.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => retryItem(item.id)}
                        className="rafeeq-btn-soft rounded-lg p-1.5"
                        aria-label="إعادة المحاولة"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="rafeeq-btn-soft rounded-lg p-1.5"
                      aria-label="حذف الملف"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {(item.status === 'uploading' || item.status === 'extracting' || item.status === 'done') && (
                    <div className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--rf-surface)]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${item.progress}%`,
                          backgroundColor: item.status === 'done' ? 'var(--rf-success)' : 'var(--rf-accent)',
                        }}
                      />
                    </div>
                  )}
                  {item.error && (
                    <p className="text-[11px]" style={{ color: 'var(--rf-danger)' }}>
                      {item.error}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* مربع نص ملصق */}
          <div className="space-y-1.5">
            <label htmlFor="rf-pasted-material" className="block text-sm font-bold">
              أو الصق نص المادة مباشرة (اختياري)
            </label>
            <textarea
              id="rf-pasted-material"
              rows={5}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="الصق هنا نص المحاضرة أو الملزمة أو الملاحظات..."
              className="rafeeq-input w-full rounded-xl p-3.5 text-sm leading-relaxed"
            />
          </div>

          <button
            type="button"
            disabled={isRunningQueue || queue.some((q) => q.status === 'uploading' || q.status === 'extracting')}
            onClick={handleSaveMaterial}
            className="rafeeq-btn-primary w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold min-h-[46px]"
          >
            {isRunningQueue ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>انتظر اكتمال التفريغ...</span>
              </>
            ) : (
              <span>حفظ المادة وبدء خط الإعداد الخماسي</span>
            )}
          </button>
        </section>
      )}

      {/* 3. استيراد ملفات تيليجرام المباشرة فقط */}
      {activeTab === 'telegram' && (
        <section className="rafeeq-card p-5 sm:p-6 space-y-5">
          <div className="flex items-start gap-3">
            <span
              className="flex h-10 w-10 items-center justify-center rounded-2xl shrink-0"
              style={{ backgroundColor: 'var(--rf-accent-soft)', color: 'var(--rf-accent)' }}
            >
              <Send className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-heading text-lg font-bold">2. استيراد ملفات تيليجرام والقروبات</h2>
              <p className="text-sm text-[var(--rf-muted)] leading-relaxed">
                يعتمد الاستيراد على الملفات المُصدَّرة مباشرة من تيليجرام بصيغ الصوتيات (MP3, M4A, OGG, WAV)، البيانات (JSON)، مستندات (PDF)، والنصوص (TXT).
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-2">
            {(
              [
                { id: 'auto', label: 'تلقائي شامل', desc: 'ينظم الفوائد ويدقق الأسئلة معاً.' },
                { id: 'notes', label: 'فوائد وملاحظات', desc: 'يركز على الكتيبات حسب الموضوع.' },
                { id: 'tajmiat', label: 'تدقيق تجميعات', desc: 'يفحص الأسئلة ويعزل المشكوك فيها.' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTgMode(opt.id)}
                className="text-right rounded-xl p-3.5 border transition-colors"
                style={{
                  backgroundColor: tgMode === opt.id ? 'var(--rf-accent-soft)' : 'var(--rf-surface)',
                  borderColor: tgMode === opt.id ? 'var(--rf-accent)' : 'var(--rf-border)',
                }}
              >
                <p className="text-sm font-bold">{opt.label}</p>
                <p className="text-xs text-[var(--rf-muted)] mt-0.5">{opt.desc}</p>
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rf-tg-source-label" className="block text-sm font-bold">
              تسمية المصدر (اختياري)
            </label>
            <input
              id="rf-tg-source-label"
              type="text"
              value={tgSourceLabel}
              onChange={(e) => setTgSourceLabel(e.target.value)}
              placeholder="مثال: قروب مراجعة الفقه — الدفعة الثانية"
              className="rafeeq-input w-full rounded-xl px-4 py-3 text-sm min-h-[46px]"
            />
          </div>

          <div
            className="rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
          >
            <div>
              <p className="text-sm font-bold">رفع الملفات المُصدَّرة من تيليجرام مباشرة</p>
              <p className="text-xs text-[var(--rf-muted)] mt-1">
                الصيغ المدعومة: MP3 · M4A · OGG · WAV · JSON · PDF · TXT
              </p>
              {tgStatus && (
                <p className="text-xs font-bold mt-2 text-[var(--rf-accent)]">{tgStatus}</p>
              )}
            </div>
            <TelegramImportButton
              aiPrefs={aiPrefs}
              existingTopics={existingTopics}
              bookletDigest={bookletDigest}
              mode={tgMode}
              sourceLabel={tgSourceLabel}
              label="إضافة ملف تيليجرام"
              onProgress={(s) => setTgStatus(s)}
              onImported={(res) => {
                setTgStatus('');
                setTgSourceLabel('');
                onTelegramImported(res);
              }}
              onError={(msg) => {
                setTgStatus('');
                onNotify('error', msg);
              }}
            />
          </div>
        </section>
      )}

      {/* 4. المظهر والثيمات */}
      {activeTab === 'theme' && (
        <section className="rafeeq-card p-5 sm:p-6 space-y-4">
          <h2 className="font-heading text-lg font-bold">المظهر وأنظمة الألوان</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {THEMES.map((t) => {
              const active = t.id === theme;
              const Icon = t.id === 'marble_olive' ? BookOpen : t.id === 'sage_forest' ? Moon : Sun;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTheme(t.id)}
                  className="text-right rounded-2xl p-4 border transition-colors flex flex-col justify-between gap-3 min-h-[140px]"
                  style={{
                    backgroundColor: active ? 'var(--rf-accent-soft)' : 'var(--rf-surface)',
                    borderColor: active ? 'var(--rf-accent)' : 'var(--rf-border)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-xl"
                      style={{ backgroundColor: t.swatch, color: '#fff' }}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </span>
                    {active && <Check className="h-5 w-5 text-[var(--rf-accent)]" />}
                  </div>
                  <div>
                    <p className="font-heading text-sm font-bold">{t.name}</p>
                    <p className="text-xs text-[var(--rf-muted)] mt-1 leading-relaxed">{t.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. ملخص المكتبة وتصدير PDF الانتقائي */}
      {activeTab === 'export' && (
        <section className="rafeeq-card p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-heading text-lg font-bold">ملخص المكتبة</h2>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums">
              {[
                { label: 'الأبواب الجاهزة', value: readyChaptersCount },
                { label: 'الشرائح', value: stats.slides },
                { label: 'الأسئلة', value: stats.questions },
                { label: 'الأخطاء', value: stats.mistakes },
                { label: 'رسائل اسألني', value: stats.askMessages },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-xl p-3 border text-center"
                  style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                >
                  <p className="font-heading text-2xl font-extrabold text-[var(--rf-accent)]">{s.value}</p>
                  <p className="text-xs text-[var(--rf-muted)] mt-0.5">{s.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t pt-5 space-y-3" style={{ borderColor: 'var(--rf-border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-heading text-base font-bold">تصدير PDF انتقائي</h3>
              <button
                type="button"
                onClick={() =>
                  onChangePrintSelection({
                    telegram: !allPrintSelected,
                    explanation: !allPrintSelected,
                    linksSlides: !allPrintSelected,
                    askMe: !allPrintSelected,
                  })
                }
                className="text-xs font-bold text-[var(--rf-accent)] hover:underline"
              >
                {allPrintSelected ? 'إلغاء تحديد الكل' : 'تحديد الكل معاً'}
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              {(
                [
                  { key: 'telegram', label: 'قسم تيليجرام والتجميعات' },
                  { key: 'explanation', label: 'قسم الشرح والاستنباطات' },
                  { key: 'linksSlides', label: 'الربط والشرائح التعليمية' },
                  { key: 'askMe', label: 'قسم اسألني والتوضيحات' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-2.5 rounded-xl px-3.5 py-3 border cursor-pointer text-sm font-medium"
                  style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                >
                  <input
                    type="checkbox"
                    checked={printSelection[item.key]}
                    onChange={(e) =>
                      onChangePrintSelection({
                        ...printSelection,
                        [item.key]: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[var(--rf-accent)]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <button
              type="button"
              disabled={
                !printSelection.telegram &&
                !printSelection.explanation &&
                !printSelection.linksSlides &&
                !printSelection.askMe
              }
              onClick={() => onExportPdf(printSelection)}
              className="rafeeq-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold min-h-[46px] w-full sm:w-auto"
            >
              <Printer className="h-4 w-4" />
              <span>تنزيل كملف PDF</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
