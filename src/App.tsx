import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  STAGE_ORDER,
  THEMES,
  type AiPreferences,
  type AppMode,
  type AskMeMessage,
  type Chapter,
  type ChapterSourceMeta,
  type EnrichItem,
  type FreeRafeeqState,
  type MistakeRecord,
  type PendingReviewQuestion,
  type PrintSelection,
  type QuestionSourceType,
  type QuizQuestion,
  type StageKey,
  type StudyTab,
  type TelegramBooklet,
  type ThemeId,
  type ToastItem,
} from './types';
import { kvGet, kvGetSync, kvSet, STORAGE_KEYS } from './lib/storage';
import {
  dedupeQuestions,
  isDuplicateQuestion,
  makeId,
  mergeTelegramBooklets,
} from './lib/arabic';
import { runChapterStage } from './lib/api';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { OfflineIndicator, ToastContainer } from './components/FeedbackChrome';
import { PrintDocument } from './components/PrintDocument';
import { SettingsPage } from './components/SettingsPage';
import { TelegramOrganizedView } from './components/TelegramOrganizedView';
import { ExplanationMainView } from './components/ExplanationMainView';
import { LinksAndSlidesMainView } from './components/LinksAndSlidesMainView';
import { SmartQuizMainView } from './components/SmartQuizMainView';
import { AskMeMainView } from './components/AskMeMainView';
import { FreeRafeeqView } from './components/FreeRafeeqView';

const DEFAULT_AI_PREFS: AiPreferences = {
  preferredModel: 'auto',
  autoFallback: true,
};

const DEFAULT_FREE_STATE: FreeRafeeqState = {
  messages: [],
  favorites: [],
  memory: '',
  persona: 'default',
  skills: {
    human_story_gentleman: true,
    social_reading: true,
    light_wit: false,
  },
};

function applyThemeToDom(themeId: ThemeId) {
  const meta = THEMES.find((t) => t.id === themeId) || THEMES[0];
  const html = document.documentElement;
  html.setAttribute('data-theme', meta.id);
  if (meta.isDark) html.classList.add('dark');
  else html.classList.remove('dark');
  const tag = document.querySelector('meta[name="theme-color"]');
  if (tag) tag.setAttribute('content', meta.bg);
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = kvGetSync<string>(STORAGE_KEYS.theme, 'marble_olive');
    return saved === 'sage_forest' || saved === 'palm_sand' ? saved : 'marble_olive';
  });
  const [aiPrefs, setAiPrefs] = useState<AiPreferences>(() =>
    kvGetSync<AiPreferences>(STORAGE_KEYS.aiPrefs, DEFAULT_AI_PREFS)
  );

  const [mode, setMode] = useState<AppMode>('study');
  const [activeTab, setActiveTab] = useState<StudyTab>('telegram');
  const [settingsSection, setSettingsSection] = useState<'ai' | 'material' | 'telegram' | 'theme' | 'export'>('ai');
  const [quizInitialSource, setQuizInitialSource] = useState<'all' | QuestionSourceType>('all');

  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [activeChapterId, setActiveChapterId] = useState<string>('');
  const [tajmiat, setTajmiat] = useState<QuizQuestion[]>([]);
  const [syncedQids, setSyncedQids] = useState<string[]>([]);
  const [telegramBooklets, setTelegramBooklets] = useState<TelegramBooklet[]>([]);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [pendingReview, setPendingReview] = useState<PendingReviewQuestion[]>([]);
  const [askMessages, setAskMessages] = useState<AskMeMessage[]>([]);
  const [freeState, setFreeState] = useState<FreeRafeeqState>(DEFAULT_FREE_STATE);

  const [printSelection, setPrintSelection] = useState<PrintSelection>({
    telegram: true,
    explanation: true,
    linksSlides: true,
    askMe: true,
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  // Refs for async background pipeline
  const chaptersRef = useRef<Chapter[]>(chapters);
  const aiPrefsRef = useRef<AiPreferences>(aiPrefs);
  const tajmiatRef = useRef<QuizQuestion[]>(tajmiat);
  const syncedQidsRef = useRef<string[]>(syncedQids);
  const runningChapterIdsRef = useRef<Set<string>>(new Set());

  chaptersRef.current = chapters;
  aiPrefsRef.current = aiPrefs;
  tajmiatRef.current = tajmiat;
  syncedQidsRef.current = syncedQids;

  // Apply theme & sync localStorage
  useEffect(() => {
    applyThemeToDom(theme);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // ignore
    }
    void kvSet(STORAGE_KEYS.theme, theme);
  }, [theme]);

  // Hydrate all stores from IndexedDB on boot
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [
        savedTheme,
        savedAiPrefs,
        savedChapters,
        savedActiveCh,
        savedTajmiat,
        savedSynced,
        savedTg,
        savedMistakes,
        savedPending,
        savedAsk,
        savedFree,
      ] = await Promise.all([
        kvGet<ThemeId>(STORAGE_KEYS.theme, 'marble_olive'),
        kvGet<AiPreferences>(STORAGE_KEYS.aiPrefs, DEFAULT_AI_PREFS),
        kvGet<Chapter[]>(STORAGE_KEYS.chapters, []),
        kvGet<string>(STORAGE_KEYS.activeChapter, ''),
        kvGet<QuizQuestion[]>(STORAGE_KEYS.tajmiat, []),
        kvGet<string[]>(STORAGE_KEYS.tajmiatSyncedQids, []),
        kvGet<TelegramBooklet[]>(STORAGE_KEYS.telegramLibrary, []),
        kvGet<MistakeRecord[]>(STORAGE_KEYS.mistakes, []),
        kvGet<PendingReviewQuestion[]>(STORAGE_KEYS.pendingReview, []),
        kvGet<AskMeMessage[]>(STORAGE_KEYS.globalAsk, []),
        kvGet<FreeRafeeqState>(STORAGE_KEYS.freeState, DEFAULT_FREE_STATE),
      ]);

      if (!mounted) return;
      if (savedTheme === 'marble_olive' || savedTheme === 'sage_forest' || savedTheme === 'palm_sand') {
        setTheme(savedTheme);
      }
      if (savedAiPrefs && savedAiPrefs.preferredModel) {
        setAiPrefs(savedAiPrefs);
      }
      setChapters(Array.isArray(savedChapters) ? savedChapters : []);
      setActiveChapterId(savedActiveCh || (Array.isArray(savedChapters) && savedChapters[0]?.id) || '');
      setTajmiat(Array.isArray(savedTajmiat) ? savedTajmiat : []);
      setSyncedQids(Array.isArray(savedSynced) ? savedSynced : []);
      setTelegramBooklets(Array.isArray(savedTg) ? savedTg : []);
      setMistakes(Array.isArray(savedMistakes) ? savedMistakes : []);
      setPendingReview(Array.isArray(savedPending) ? savedPending : []);
      setAskMessages(Array.isArray(savedAsk) ? savedAsk : []);
      if (savedFree && Array.isArray(savedFree.messages)) {
        setFreeState({ ...DEFAULT_FREE_STATE, ...savedFree });
      }
      setHydrated(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Persist changes after hydration
  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.aiPrefs, aiPrefs);
  }, [aiPrefs, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.chapters, chapters);
  }, [chapters, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.activeChapter, activeChapterId);
  }, [activeChapterId, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.tajmiat, tajmiat);
  }, [tajmiat, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.tajmiatSyncedQids, syncedQids);
  }, [syncedQids, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.telegramLibrary, telegramBooklets);
  }, [telegramBooklets, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.mistakes, mistakes);
  }, [mistakes, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.pendingReview, pendingReview);
  }, [pendingReview, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.globalAsk, askMessages);
  }, [askMessages, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    void kvSet(STORAGE_KEYS.freeState, freeState);
  }, [freeState, hydrated]);

  // Network listeners
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Toast helper (4.5s auto-dismiss)
  const notify = useCallback((kind: 'success' | 'error', message: string) => {
    const id = makeId();
    setToasts((prev) => [...prev.slice(-2), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleCycleTheme = useCallback(() => {
    const idx = THEMES.findIndex((t) => t.id === theme);
    const next = THEMES[(idx + 1) % THEMES.length];
    setTheme(next.id);
    notify('success', `تم التبديل إلى المظهر: ${next.name}`);
  }, [theme, notify]);

  // Active chapter
  const activeChapter = useMemo(
    () => chapters.find((c) => c.id === activeChapterId) || chapters[0] || null,
    [chapters, activeChapterId]
  );

  // Check if any background stage is running
  const isPreparingBackground = useMemo(
    () => chapters.some((ch) => STAGE_ORDER.some((k) => ch.stageStatus[k] === 'running')),
    [chapters]
  );

  // Booklet digest used as primary reference in Telegram audit / Quiz generation
  const bookletDigest = useMemo(() => {
    const parts = chapters.map((ch) =>
      [ch.title, ch.coveredTopicsSummary, ch.explanationMarkdown.slice(0, 4000)]
        .filter(Boolean)
        .join('\n')
    );
    return parts.join('\n\n').slice(0, 35_000);
  }, [chapters]);

  // Unified deduplicated question bank across all 3 sources
  const allQuestions = useMemo(() => {
    const combined: QuizQuestion[] = [];
    // 1. Tajmiat
    for (const q of tajmiat) combined.push(q);
    // 2. Chapter deductions MCQs + extra generated questions
    for (const ch of chapters) {
      for (const ded of ch.deductions) {
        if (ded.mcq?.question) {
          combined.push({
            id: `ded_${ded.id}`,
            topic: ch.title,
            chapterId: ch.id,
            source: 'chapter',
            sourceLabel: 'استنباط ذكي',
            question: ded.mcq.question,
            options: ded.mcq.options || [],
            correctIndex: ded.mcq.correctIndex ?? 0,
            explanation: ded.mcq.explanation || '',
            quickRule: ded.mcq.quickRule || '',
            trap: ded.qiyasTrap || '',
            createdAt: ch.updatedAt,
          });
        }
      }
      for (const eq of ch.extraQuestions || []) {
        combined.push(eq);
      }
    }
    return dedupeQuestions(combined);
  }, [tajmiat, chapters]);

  // Background 5-stage pipeline runner
  const runPipeline = useCallback(
    async (chapterId: string, startStage: StageKey = 'explanation') => {
      if (runningChapterIdsRef.current.has(chapterId)) return;
      runningChapterIdsRef.current.add(chapterId);

      const startIdx = STAGE_ORDER.indexOf(startStage);

      try {
        for (let i = startIdx; i < STAGE_ORDER.length; i++) {
          const stage = STAGE_ORDER[i];
          const currentChapter = chaptersRef.current.find((c) => c.id === chapterId);
          if (!currentChapter) break;

          // Mark running
          setChapters((prev) =>
            prev.map((ch) =>
              ch.id === chapterId
                ? {
                    ...ch,
                    stageStatus: { ...ch.stageStatus, [stage]: 'running' },
                    stageError: { ...ch.stageError, [stage]: undefined },
                  }
                : ch
            )
          );

          try {
            const res = await runChapterStage(
              {
                stage,
                chapterTitle: currentChapter.title,
                rawContent: currentChapter.rawContent,
                coveredTopicsSummary: currentChapter.coveredTopicsSummary,
                existingExplanation: currentChapter.explanationMarkdown,
              },
              aiPrefsRef.current
            );

            const data = res.data || {};

            setChapters((prev) =>
              prev.map((ch) => {
                if (ch.id !== chapterId) return ch;
                const updated: Chapter = {
                  ...ch,
                  updatedAt: Date.now(),
                  stageStatus: { ...ch.stageStatus, [stage]: 'done' },
                };
                if (stage === 'explanation') {
                  updated.definitions = Array.isArray(data.definitions) ? data.definitions : ch.definitions;
                  updated.conceptMaps = Array.isArray(data.conceptMaps) ? data.conceptMaps : ch.conceptMaps;
                  updated.explanationMarkdown = data.explanationMarkdown || ch.explanationMarkdown;
                  updated.coveredTopicsSummary = data.coveredTopicsSummary || ch.coveredTopicsSummary;
                } else if (stage === 'subtleties') {
                  updated.subtleties = Array.isArray(data.subtleties) ? data.subtleties : ch.subtleties;
                } else if (stage === 'mental_links') {
                  updated.comparisons = Array.isArray(data.comparisons) ? data.comparisons : ch.comparisons;
                  updated.memoryCodes = Array.isArray(data.memoryCodes) ? data.memoryCodes : ch.memoryCodes;
                  updated.examAlerts = Array.isArray(data.examAlerts) ? data.examAlerts : ch.examAlerts;
                } else if (stage === 'deductions') {
                  const withIds = (Array.isArray(data.deductions) ? data.deductions : []).map((d: any) => ({
                    ...d,
                    id: d.id || makeId(),
                  }));
                  updated.deductions = withIds;
                } else if (stage === 'slides') {
                  updated.slides = Array.isArray(data.slides) ? data.slides : ch.slides;
                }
                return updated;
              })
            );

            // Auto-sync deduction MCQs to tajmiat bank without duplicates
            if (stage === 'deductions' && Array.isArray(data.deductions)) {
              const newQs: QuizQuestion[] = [];
              const newlySynced: string[] = [];
              const existingSynced = new Set(syncedQidsRef.current);

              for (const d of data.deductions) {
                const qText = d?.mcq?.question;
                if (!qText) continue;
                const qid = d.id || qText.slice(0, 48);
                if (existingSynced.has(qid)) continue;
                const dup = [...tajmiatRef.current, ...newQs].some((t) =>
                  isDuplicateQuestion(t.question, qText)
                );
                if (!dup) {
                  newQs.push({
                    id: makeId(),
                    topic: currentChapter.title,
                    chapterId: currentChapter.id,
                    source: 'tajmiat',
                    sourceLabel: 'استنباط ذكي متزامن',
                    question: qText,
                    options: d.mcq.options || [],
                    correctIndex: Math.min(Math.max(Number(d.mcq.correctIndex) || 0, 0), 3),
                    explanation: d.mcq.explanation || '',
                    quickRule: d.mcq.quickRule || '',
                    trap: d.qiyasTrap || '',
                    createdAt: Date.now(),
                  });
                }
                newlySynced.push(qid);
              }
              if (newQs.length > 0) {
                setTajmiat((prev) => [...newQs, ...prev]);
              }
              if (newlySynced.length > 0) {
                setSyncedQids((prev) => Array.from(new Set([...prev, ...newlySynced])));
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'تعذّر إكمال هذه المرحلة.';
            setChapters((prev) =>
              prev.map((ch) =>
                ch.id === chapterId
                  ? {
                      ...ch,
                      stageStatus: { ...ch.stageStatus, [stage]: 'error' },
                      stageError: { ...ch.stageError, [stage]: msg },
                    }
                  : ch
              )
            );
            notify('error', msg);
            return;
          }
        }

        notify('success', 'اكتمل إعداد جميع مراحل الباب الخمس بنجاح.');
      } finally {
        runningChapterIdsRef.current.delete(chapterId);
      }
    },
    [notify]
  );

  // Save chapter material from SettingsPage & launch background pipeline
  const handleSaveChapterMaterial = useCallback(
    (payload: {
      targetMode: 'new' | 'append';
      existingChapterId: string;
      title: string;
      combinedText: string;
      sources: ChapterSourceMeta[];
      hasMediaPurged: boolean;
    }) => {
      const now = Date.now();
      let targetId = '';

      if (payload.targetMode === 'append' && payload.existingChapterId) {
        targetId = payload.existingChapterId;
        setChapters((prev) =>
          prev.map((ch) =>
            ch.id === targetId
              ? {
                  ...ch,
                  rawContent: `${ch.rawContent}\n\n${payload.combinedText}`,
                  sources: [...ch.sources, ...payload.sources],
                  mediaPurgedNotice: ch.mediaPurgedNotice || payload.hasMediaPurged,
                  updatedAt: now,
                  stageStatus: {
                    explanation: 'pending',
                    subtleties: 'pending',
                    mental_links: 'pending',
                    deductions: 'pending',
                    slides: 'pending',
                  },
                }
              : ch
          )
        );
      } else {
        targetId = makeId();
        const newChapter: Chapter = {
          id: targetId,
          title: payload.title,
          createdAt: now,
          updatedAt: now,
          pinned: false,
          rawContent: payload.combinedText,
          sources: payload.sources,
          mediaPurgedNotice: payload.hasMediaPurged,
          stageStatus: {
            explanation: 'pending',
            subtleties: 'pending',
            mental_links: 'pending',
            deductions: 'pending',
            slides: 'pending',
          },
          coveredTopicsSummary: '',
          definitions: [],
          conceptMaps: [],
          explanationMarkdown: '',
          subtleties: [],
          comparisons: [],
          memoryCodes: [],
          examAlerts: [],
          deductions: [],
          slides: [],
          extraQuestions: [],
        };
        setChapters((prev) => [newChapter, ...prev]);
      }

      setActiveChapterId(targetId);
      setMode('study');
      setActiveTab('explanation');
      notify('success', 'تم حفظ المادة وبدأ خط الإعداد الخماسي في الخلفية.');
      setTimeout(() => {
        void runPipeline(targetId, 'explanation');
      }, 60);
    },
    [notify, runPipeline]
  );

  // Unified Telegram file import handler
  const handleTelegramImported = useCallback(
    (result: {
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
    }) => {
      if (result.booklets.length > 0) {
        setTelegramBooklets((prev) =>
          mergeTelegramBooklets(prev, result.booklets, result.sourceLabel)
        );
      }

      let addedVerified = 0;
      if (result.verifiedQuestions.length > 0) {
        setTajmiat((prev) => {
          const next = [...prev];
          for (const vq of result.verifiedQuestions) {
            if (!vq?.question?.trim()) continue;
            const dup = next.some((e) => isDuplicateQuestion(e.question, vq.question));
            if (!dup) {
              next.unshift({
                id: makeId(),
                topic: vq.topic || result.sourceLabel || 'تيليجرام',
                source: 'telegram_library',
                sourceLabel: result.sourceLabel,
                question: vq.question,
                options: Array.isArray(vq.options) ? vq.options : [],
                correctIndex: Math.min(Math.max(Number(vq.correctIndex) || 0, 0), 3),
                explanation: vq.explanation || '',
                quickRule: vq.quickRule || '',
                trap: vq.trap || '',
                createdAt: Date.now(),
              });
              addedVerified++;
            }
          }
          return next;
        });
      }

      if (result.flaggedQuestions.length > 0) {
        const flagged: PendingReviewQuestion[] = result.flaggedQuestions.map((fq) => ({
          id: makeId(),
          topic: fq.topic || result.sourceLabel || 'مراجعة معلقة',
          sourceLabel: result.sourceLabel,
          question: fq.question,
          options: Array.isArray(fq.options) ? fq.options : [],
          status: fq.status || 'doubtful',
          doubtReason: fq.doubtReason || 'يحتاج تحققاً إضافياً',
          fiqhRuleNote: fq.fiqhRuleNote || '',
          createdAt: Date.now(),
        }));
        setPendingReview((prev) => [...flagged, ...prev]);
      }

      setMode('study');
      setActiveTab('telegram');
      notify(
        'success',
        `تم تنظيم ملف تيليجرام: ${result.booklets.length} كتيب · ${addedVerified} سؤال موثّق · ${result.flaggedQuestions.length} معزول للمراجعة.`
      );
    },
    [notify]
  );

  // Record mistake in SmartQuiz
  const handleRecordMistake = useCallback((q: QuizQuestion, selectedIndex: number) => {
    setMistakes((prev) => {
      const idx = prev.findIndex((m) => isDuplicateQuestion(m.question, q.question));
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          wrongCount: next[idx].wrongCount + 1,
          lastSelectedIndex: selectedIndex,
          lastWrongAt: Date.now(),
        };
        return next;
      }
      return [
        {
          id: makeId(),
          questionId: q.id,
          topic: q.topic,
          source: q.source,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          lastSelectedIndex: selectedIndex,
          explanation: q.explanation,
          quickRule: q.quickRule,
          trap: q.trap,
          wrongCount: 1,
          lastWrongAt: Date.now(),
        },
        ...prev,
      ];
    });
  }, []);

  // Selective or single-section PDF export using crisp RTL browser print
  const triggerPrintPdf = useCallback((selection?: PrintSelection) => {
    if (selection) {
      setPrintSelection(selection);
    }
    window.setTimeout(() => {
      window.print();
    }, 120);
  }, []);

  const libraryStats = useMemo(
    () => ({
      readyChapters: chapters.filter((c) => STAGE_ORDER.every((k) => c.stageStatus[k] === 'done')).length,
      slides: chapters.reduce((acc, c) => acc + (c.slides?.length || 0), 0),
      questions: allQuestions.length,
      mistakes: mistakes.length,
      askMessages: askMessages.length,
    }),
    [chapters, allQuestions, mistakes, askMessages]
  );

  return (
    <div className="min-h-dvh flex flex-col" style={{ backgroundColor: 'var(--rf-bg)', color: 'var(--rf-text)' }}>
      {/* الشريط العلوي */}
      <TopBar
        mode={mode}
        onModeChange={(nextMode) => {
          if (nextMode === 'settings') setSettingsSection('ai');
          setMode(nextMode);
        }}
        onGoHome={() => {
          setMode('study');
          setActiveTab('telegram');
        }}
        theme={theme}
        onCycleTheme={handleCycleTheme}
        isPreparingBackground={isPreparingBackground}
      />

      {/* إشعارات Toast ومؤشر انقطاع الشبكة */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <OfflineIndicator isOffline={isOffline} />

      {/* المحتوى الرئيسي */}
      <main
        className={`no-print mx-auto w-full max-w-6xl flex-1 px-3 sm:px-5 pt-28 sm:pt-20 ${
          mode === 'study' ? 'pb-24' : 'pb-10'
        }`}
      >
        {mode === 'settings' && (
          <SettingsPage
            initialSection={settingsSection}
            theme={theme}
            onSelectTheme={(t) => {
              setTheme(t);
              const meta = THEMES.find((x) => x.id === t);
              if (meta) notify('success', `تم تفعيل مظهر: ${meta.name}`);
            }}
            aiPrefs={aiPrefs}
            onChangeAiPrefs={setAiPrefs}
            chapters={chapters}
            existingTopics={telegramBooklets.map((b) => b.topic)}
            bookletDigest={bookletDigest}
            stats={libraryStats}
            printSelection={printSelection}
            onChangePrintSelection={setPrintSelection}
            onExportPdf={(sel) => triggerPrintPdf(sel)}
            onSaveChapterMaterial={handleSaveChapterMaterial}
            onTelegramImported={handleTelegramImported}
            onNotify={notify}
            onBack={() => setMode('study')}
          />
        )}

        {mode === 'free' && (
          <FreeRafeeqView
            state={freeState}
            aiPrefs={aiPrefs}
            onChangeState={setFreeState}
            onNotify={notify}
          />
        )}

        {mode === 'study' && activeTab === 'telegram' && (
          <TelegramOrganizedView
            booklets={telegramBooklets}
            tajmiat={tajmiat}
            pendingReview={pendingReview}
            aiPrefs={aiPrefs}
            bookletDigest={bookletDigest}
            onTelegramImported={handleTelegramImported}
            onDeleteBooklet={(id) => {
              setTelegramBooklets((prev) => prev.filter((b) => b.id !== id));
              notify('success', 'تم حذف الكتيب.');
            }}
            onDeletePending={(id) => {
              setPendingReview((prev) => prev.filter((p) => p.id !== id));
            }}
            onSolveInQuiz={() => {
              setQuizInitialSource('telegram_library');
              setActiveTab('quiz');
            }}
            onExportPdf={() =>
              triggerPrintPdf({
                telegram: true,
                explanation: false,
                linksSlides: false,
                askMe: false,
              })
            }
            onNotify={notify}
          />
        )}

        {mode === 'study' && activeTab === 'explanation' && (
          <ExplanationMainView
            chapters={chapters}
            activeChapter={activeChapter}
            onSelectChapter={setActiveChapterId}
            onTogglePin={(id) => {
              setChapters((prev) =>
                prev.map((ch) => (ch.id === id ? { ...ch, pinned: !ch.pinned } : ch))
              );
            }}
            onAddNewChapter={() => {
              setSettingsSection('material');
              setMode('settings');
            }}
            onRetryStage={(chId, fromStage) => {
              void runPipeline(chId, fromStage);
            }}
            onExportPdf={() =>
              triggerPrintPdf({
                telegram: false,
                explanation: true,
                linksSlides: false,
                askMe: false,
              })
            }
          />
        )}

        {mode === 'study' && activeTab === 'links_slides' && (
          <LinksAndSlidesMainView
            chapters={chapters}
            activeChapter={activeChapter}
            onSelectChapter={setActiveChapterId}
            onExportPdf={() =>
              triggerPrintPdf({
                telegram: false,
                explanation: false,
                linksSlides: true,
                askMe: false,
              })
            }
          />
        )}

        {mode === 'study' && activeTab === 'quiz' && (
          <SmartQuizMainView
            allQuestions={allQuestions}
            mistakes={mistakes}
            bookletDigest={bookletDigest}
            aiPrefs={aiPrefs}
            initialSource={quizInitialSource}
            onRecordMistake={handleRecordMistake}
            onDeleteMistake={(id) => setMistakes((prev) => prev.filter((m) => m.id !== id))}
            onClearAllMistakes={() => {
              setMistakes([]);
              notify('success', 'تم مسح سجل الأخطاء.');
            }}
            onAddGeneratedQuestions={(qs) => {
              if (activeChapter) {
                setChapters((prev) =>
                  prev.map((ch) =>
                    ch.id === activeChapter.id
                      ? { ...ch, extraQuestions: [...qs, ...(ch.extraQuestions || [])] }
                      : ch
                  )
                );
              } else {
                setTajmiat((prev) => [...qs, ...prev]);
              }
            }}
            onNotify={notify}
          />
        )}

        {mode === 'study' && activeTab === 'ask_me' && (
          <AskMeMainView
            chapters={chapters}
            allQuestions={allQuestions}
            messages={askMessages}
            aiPrefs={aiPrefs}
            onAddMessage={(msg) => setAskMessages((prev) => [...prev, msg])}
            onMarkEnrichAdded={(messageId, enrichId) => {
              setAskMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId
                    ? {
                        ...m,
                        enrichItems: m.enrichItems?.map((it) =>
                          it.id === enrichId ? { ...it, addedToTajmiat: true } : it
                        ),
                      }
                    : m
                )
              );
            }}
            onAddToTajmiat={(item: EnrichItem) => {
              if (!item.mcq?.question) return;
              setTajmiat((prev) => {
                if (prev.some((q) => isDuplicateQuestion(q.question, item.mcq.question))) {
                  notify('success', 'هذا السؤال موجود مسبقاً في التجميعات.');
                  return prev;
                }
                notify('success', 'تمت إضافة السؤال إلى بنك التجميعات.');
                return [
                  {
                    id: makeId(),
                    topic: item.title,
                    source: 'tajmiat',
                    sourceLabel: 'إثراء اللمبة الذكية',
                    question: item.mcq.question,
                    options: item.mcq.options || [],
                    correctIndex: Math.min(Math.max(Number(item.mcq.correctIndex) || 0, 0), 3),
                    explanation: item.mcq.explanation || '',
                    quickRule: item.mcq.quickRule || '',
                    createdAt: Date.now(),
                  },
                  ...prev,
                ];
              });
            }}
            onClearMessages={() => {
              setAskMessages([]);
              notify('success', 'تم مسح محادثة اسألني.');
            }}
            onExportPdf={() =>
              triggerPrintPdf({
                telegram: false,
                explanation: false,
                linksSlides: false,
                askMe: true,
              })
            }
            onNotify={notify}
          />
        )}
      </main>

      {/* الشريط السفلي الثابت (5 تبويبات في وضع التعليم/الملزمة) */}
      {mode === 'study' && (
        <BottomNav
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (tab === 'quiz') setQuizInitialSource('all');
            setActiveTab(tab);
          }}
          telegramBookletsCount={telegramBooklets.length}
          mistakesCount={mistakes.length}
        />
      )}

      {/* مستند الطباعة العربي RTL لتصدير PDF عالي الدقة */}
      <PrintDocument
        selection={printSelection}
        chapters={chapters}
        activeChapter={activeChapter}
        telegramBooklets={telegramBooklets}
        tajmiat={tajmiat}
        askMessages={askMessages}
      />
    </div>
  );
}
