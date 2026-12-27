import { useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  X,
  Volume2,
  Pause,
  Play,
  Copy,
  Star,
  SlidersHorizontal,
  Loader2,
  RefreshCw,
  Trash2,
  FileText,
} from 'lucide-react';
import {
  FREE_PERSONAS,
  type AiPreferences,
  type FreeRafeeqState,
  type FreeSkills,
} from '../types';
import {
  requestFreeRafeeqHandoff,
  requestFreeRafeeqTts,
  sendFreeRafeeqMessage,
} from '../lib/api';
import { formatFileSize, makeId } from '../lib/arabic';

interface FreeRafeeqViewProps {
  state: FreeRafeeqState;
  aiPrefs: AiPreferences;
  onChangeState: (next: FreeRafeeqState) => void;
  onNotify: (kind: 'success' | 'error', message: string) => void;
}

const REWRITE_STYLES = [
  { action: 'rewrite_like_me', label: 'كأني أنا' },
  { action: 'rewrite_shorter', label: 'أقصر' },
  { action: 'rewrite_classier', label: 'أرقى' },
  { action: 'rewrite_stronger', label: 'أقوى' },
  { action: 'rewrite_warmer', label: 'أدفأ' },
  { action: 'rewrite_witty', label: 'ردود كوميدية وذبات خفيفة' },
];

export function FreeRafeeqView({
  state,
  aiPrefs,
  onChangeState,
  onNotify,
}: FreeRafeeqViewProps) {
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [rewriteOpenId, setRewriteOpenId] = useState<string | null>(null);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [handoffMemo, setHandoffMemo] = useState('');
  const [handoffLoading, setHandoffLoading] = useState(false);

  // TTS playback state + in-memory cache
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [ttsPlayingId, setTtsPlayingId] = useState<string | null>(null);
  const [ttsPaused, setTtsPaused] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  async function handleSend(action = 'chat', targetText?: string) {
    const trimmed = input.trim();
    if (!trimmed && !targetText && files.length === 0 && action !== 'memory_opinion') {
      return;
    }
    if (sending) return;

    setSending(true);
    setRewriteOpenId(null);

    const attachedMeta = files.map((f) => ({ name: f.name, size: f.size, type: f.type }));
    const currentFiles = [...files];

    let nextMessages = [...state.messages];
    if (!action.startsWith('rewrite_')) {
      const userLabel =
        action === 'memory_opinion'
          ? 'اسمع، أبغى رأيك بشخصيتي.'
          : trimmed || (currentFiles.length ? `مرفقات (${currentFiles.length})` : '');
      if (userLabel) {
        nextMessages.push({
          id: makeId(),
          role: 'user',
          text: userLabel,
          action,
          attachments: attachedMeta.length ? attachedMeta : undefined,
          createdAt: Date.now(),
        });
      }
      nextMessages = nextMessages.slice(-120);
      onChangeState({ ...state, messages: nextMessages });
    }

    setInput('');
    setFiles([]);

    try {
      const res = await sendFreeRafeeqMessage(
        {
          message: trimmed,
          action,
          persona: state.persona,
          skills: state.skills as unknown as Record<string, boolean>,
          memory: state.memory,
          history: state.messages.slice(-12).map((m) => ({ role: m.role, text: m.text })),
          targetText,
          files: currentFiles,
        },
        aiPrefs
      );

      const finalMessages = [
        ...nextMessages,
        {
          id: makeId(),
          role: 'assistant' as const,
          text: res.reply,
          action,
          createdAt: Date.now(),
        },
      ].slice(-120);

      onChangeState({
        ...state,
        messages: finalMessages,
        memory: res.updatedMemory || state.memory,
      });

      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر إرسال الرسالة.');
    } finally {
      setSending(false);
    }
  }

  async function handleToggleTts(msgId: string, text: string) {
    // Pause / Resume currently active track
    if (ttsPlayingId === msgId && audioRef.current) {
      if (audioRef.current.paused) {
        await audioRef.current.play();
        setTtsPaused(false);
      } else {
        audioRef.current.pause();
        setTtsPaused(true);
      }
      return;
    }

    // Stop previous track
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setTtsPlayingId(null);
      setTtsPaused(false);
    }

    let dataUrl = ttsCacheRef.current.get(msgId);
    if (!dataUrl) {
      setTtsLoadingId(msgId);
      try {
        const res = await requestFreeRafeeqTts(text);
        dataUrl = `data:${res.mimeType || 'audio/wav'};base64,${res.data}`;
        ttsCacheRef.current.set(msgId, dataUrl);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'تعذّر توليد الصوت.');
        setTtsLoadingId(null);
        return;
      } finally {
        setTtsLoadingId(null);
      }
    }

    const audio = new Audio(dataUrl);
    audioRef.current = audio;
    setTtsPlayingId(msgId);
    setTtsPaused(false);
    audio.onended = () => {
      setTtsPlayingId(null);
      setTtsPaused(false);
    };
    audio.onerror = () => {
      setTtsPlayingId(null);
      setTtsPaused(false);
      onNotify('error', 'تعذّر تشغيل المقطع الصوتي.');
    };
    await audio.play();
  }

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('success', 'تم النسخ إلى الحافظة.');
    } catch {
      onNotify('error', 'تعذّر النسخ التلقائي.');
    }
  }

  function handleSaveFavorite(text: string) {
    if (state.favorites.some((f) => f.text === text)) {
      onNotify('success', 'هذا الرد محفوظ مسبقاً في المفضلة.');
      return;
    }
    const nextFavs = [{ id: makeId(), text, createdAt: Date.now() }, ...state.favorites].slice(0, 200);
    onChangeState({ ...state, favorites: nextFavs });
    onNotify('success', 'تم حفظ الرد في المفضلة.');
  }

  function handleDeleteFavorite(id: string) {
    onChangeState({ ...state, favorites: state.favorites.filter((f) => f.id !== id) });
  }

  function toggleSkill(key: keyof FreeSkills) {
    onChangeState({
      ...state,
      skills: {
        ...state.skills,
        [key]: !state.skills[key],
      },
    });
  }

  async function handleGenerateHandoff() {
    setHandoffLoading(true);
    try {
      const res = await requestFreeRafeeqHandoff(
        {
          history: state.messages.map((m) => ({ role: m.role, text: m.text })),
          memory: state.memory,
        },
        aiPrefs
      );
      setHandoffMemo(res.memo);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذّر إنشاء مذكرة التسليم.');
    } finally {
      setHandoffLoading(false);
    }
  }

  return (
    <div className="rafeeq-free-scope mx-auto max-w-3xl space-y-4 rf-animate-in">
      {/* شريط أدوات رفيق الحر */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-heading text-xl font-extrabold">رفيق الحر</h1>
          <p className="text-xs text-[var(--rf-muted)]">
            {FREE_PERSONAS.find((p) => p.id === state.persona)?.label || 'رفيق المتزن'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFavoritesOpen(true)}
            className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap min-h-[40px]"
          >
            <Star className="h-3.5 w-3.5" />
            <span>المفضلة ({state.favorites.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap min-h-[40px]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>إعدادات رفيق الحر</span>
          </button>
        </div>
      </div>

      {/* المحادثة */}
      <div className="space-y-4 min-h-[46vh]">
        {state.messages.length === 0 ? (
          <div className="rafeeq-card p-10 text-center space-y-2.5">
            <h2 className="font-heading text-lg font-bold">سولف معي على راحتك</h2>
            <p className="rafeeq-free-prose text-sm text-[var(--rf-muted)] max-w-md mx-auto">
              اكتب أي سالفة أو موقف أو مرفق، وبعطيك الزبدة أو برتّبه لك كأنك أنت تسولف أو بصيغ لك رد جنتلمان راقٍ بفقرات بشرية طبيعية.
            </p>
          </div>
        ) : (
          state.messages.map((m) => {
            const isUser = m.role === 'user';
            const isThisPlaying = ttsPlayingId === m.id;
            const isThisLoading = ttsLoadingId === m.id;
            const paragraphs = m.text.split(/\n{2,}/).filter(Boolean);

            return (
              <article
                key={m.id}
                className={`rafeeq-card p-5 space-y-3 ${isUser ? 'mr-0 sm:mr-14' : 'ml-0 sm:ml-6'}`}
                style={isUser ? { backgroundColor: 'var(--rf-surface)' } : undefined}
              >
                <div className="rafeeq-free-prose">
                  {paragraphs.map((p, pi) => (
                    <p key={pi}>{p}</p>
                  ))}
                </div>

                {m.attachments && m.attachments.length > 0 && (
                  <p className="text-xs text-[var(--rf-muted)]">
                    مرفقات: {m.attachments.map((a) => `${a.name} (${formatFileSize(a.size)})`).join(' · ')}
                  </p>
                )}

                {!isUser && (
                  <div className="pt-2.5 border-t flex flex-wrap items-center gap-2" style={{ borderColor: 'var(--rf-border)' }}>
                    <button
                      type="button"
                      disabled={isThisLoading}
                      onClick={() => void handleToggleTts(m.id, m.text)}
                      className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                    >
                      {isThisLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isThisPlaying && !ttsPaused ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : isThisPlaying && ttsPaused ? (
                        <Play className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isThisLoading
                          ? 'جاري التجهيز...'
                          : isThisPlaying && !ttsPaused
                            ? 'إيقاف مؤقت'
                            : isThisPlaying && ttsPaused
                              ? 'استئناف'
                              : 'استماع'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopy(m.text)}
                      className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>نسخ</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveFavorite(m.text)}
                      className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                    >
                      <Star className="h-3.5 w-3.5" />
                      <span>حفظ بالمفضلة</span>
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setRewriteOpenId(rewriteOpenId === m.id ? null : m.id)}
                        className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>أعد صياغته</span>
                      </button>

                      {rewriteOpenId === m.id && (
                        <div
                          className="absolute right-0 bottom-full mb-2 z-30 w-56 rounded-2xl border p-1.5 shadow-xl"
                          style={{ backgroundColor: 'var(--rf-card)', borderColor: 'var(--rf-border)' }}
                        >
                          {REWRITE_STYLES.map((st) => (
                            <button
                              key={st.action}
                              type="button"
                              onClick={() => void handleSend(st.action, m.text)}
                              className="w-full text-right rounded-xl px-3 py-2 text-xs font-bold hover:bg-[var(--rf-surface)] transition-colors"
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* الأزرار الذكية الثلاثة + مربع الإدخال */}
      <div className="rafeeq-card p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSend('organize_story')}
            className="rafeeq-btn-soft rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[38px]"
          >
            رتّب سالفتي كأني أنا أسولف 🗣️
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSend('gentleman_reply')}
            className="rafeeq-btn-soft rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[38px]"
          >
            رد جنتلمان وبرستيج 🎩
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSend('bottom_line')}
            className="rafeeq-btn-soft rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[38px]"
          >
            عطني الزبدة 💡
          </button>
        </div>

        {files.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {files.map((f, idx) => (
              <span
                key={`${f.name}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs border"
                style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
              >
                <FileText className="h-3.5 w-3.5 text-[var(--rf-accent)]" />
                <span className="max-w-[140px] truncate">{f.name}</span>
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="إزالة المرفق"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,image/*,.pdf,.txt,.md,.json"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                const picked = Array.from(e.target.files).slice(0, 8 - files.length);
                setFiles((prev) => [...prev, ...picked].slice(0, 8));
                e.target.value = '';
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="إرفاق ملفات"
            className="rafeeq-btn-soft flex h-[48px] w-[48px] items-center justify-center rounded-xl shrink-0"
          >
            <Paperclip className="h-5 w-5" />
          </button>

          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend('chat');
              }
            }}
            placeholder="اكتب سالفتك أو سؤالك... (Enter للإرسال، Shift+Enter لسطر جديد)"
            className="rafeeq-input flex-1 rounded-xl p-3 text-sm leading-relaxed resize-none"
          />

          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSend('chat')}
            aria-label="إرسال"
            className="rafeeq-btn-primary flex h-[48px] w-[48px] items-center justify-center rounded-xl shrink-0"
          >
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* درج المفضلة الجانبي */}
      {favoritesOpen && (
        <div className="fixed inset-0 z-50 flex justify-start bg-black/35 backdrop-blur-[2px]">
          <aside
            className="h-full w-[min(92vw,420px)] overflow-y-auto p-5 space-y-4 border-l shadow-2xl"
            style={{ backgroundColor: 'var(--rf-card)', borderColor: 'var(--rf-border)' }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--rf-border)' }}>
              <h2 className="font-heading text-lg font-extrabold">المفضلة ({state.favorites.length})</h2>
              <button
                type="button"
                onClick={() => setFavoritesOpen(false)}
                className="rafeeq-btn-soft rounded-xl p-2"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {state.favorites.length === 0 ? (
              <p className="text-sm text-[var(--rf-muted)] py-8 text-center">
                لم تحفظ أي ردود في المفضلة بعد.
              </p>
            ) : (
              <div className="space-y-3">
                {state.favorites.map((fav) => (
                  <div
                    key={fav.id}
                    className="rounded-2xl p-4 border space-y-2.5"
                    style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                  >
                    <p className="rafeeq-free-prose text-sm">{fav.text}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopy(fav.text)}
                        className="rafeeq-btn-soft rounded-lg px-2.5 py-1 text-xs font-bold"
                      >
                        نسخ
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFavorite(fav.id)}
                        className="rafeeq-btn-soft rounded-lg p-1.5"
                        aria-label="حذف من المفضلة"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>
          <button
            type="button"
            className="flex-1 cursor-default"
            aria-label="إغلاق الدرج"
            onClick={() => setFavoritesOpen(false)}
          />
        </div>
      )}

      {/* درج إعدادات رفيق الحر */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex justify-start bg-black/35 backdrop-blur-[2px]">
          <aside
            className="h-full w-[min(92vw,440px)] overflow-y-auto p-5 space-y-6 border-l shadow-2xl"
            style={{ backgroundColor: 'var(--rf-card)', borderColor: 'var(--rf-border)' }}
          >
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--rf-border)' }}>
              <h2 className="font-heading text-lg font-extrabold">إعدادات رفيق الحر</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rafeeq-btn-soft rounded-xl p-2"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1. 5 شخصيات */}
            <section className="space-y-2.5">
              <h3 className="font-heading text-sm font-bold text-[var(--rf-accent)]">1. شخصية رفيق</h3>
              <div className="space-y-2">
                {FREE_PERSONAS.map((p) => {
                  const active = state.persona === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onChangeState({ ...state, persona: p.id })}
                      className="w-full text-right rounded-xl p-3 border transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--rf-accent-soft)' : 'var(--rf-surface)',
                        borderColor: active ? 'var(--rf-accent)' : 'var(--rf-border)',
                      }}
                    >
                      <p className="text-sm font-bold">{p.label}</p>
                      <p className="text-xs text-[var(--rf-muted)]">{p.desc}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. 3 مهارات */}
            <section className="space-y-2.5 border-t pt-4" style={{ borderColor: 'var(--rf-border)' }}>
              <h3 className="font-heading text-sm font-bold text-[var(--rf-accent)]">2. المهارات الافتراضية</h3>
              {(
                [
                  {
                    key: 'human_story_gentleman',
                    label: 'ترتيب السوالف وصياغة الجنتلمان',
                    desc: 'فقرات بشرية طبيعية بلا قوائم ولا ديباجات.',
                  },
                  {
                    key: 'social_reading',
                    label: 'قراءة النبرة وما بين السطور',
                    desc: 'يلتقط المعنى الاجتماعي والنفسي خلف الموقف.',
                  },
                  {
                    key: 'light_wit',
                    label: 'خفة الظل والرد الذكي الموزون',
                    desc: 'لمسة لطيفة ذكية عند ملاءمة السياق.',
                  },
                ] as const
              ).map((sk) => (
                <label
                  key={sk.key}
                  className="flex items-start gap-3 rounded-xl p-3 border cursor-pointer"
                  style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                >
                  <input
                    type="checkbox"
                    checked={state.skills[sk.key]}
                    onChange={() => toggleSkill(sk.key)}
                    className="mt-1 h-4 w-4 accent-[var(--rf-accent)]"
                  />
                  <div>
                    <p className="text-sm font-bold">{sk.label}</p>
                    <p className="text-xs text-[var(--rf-muted)]">{sk.desc}</p>
                  </div>
                </label>
              ))}
            </section>

            {/* 3. ذاكرة رفيق الحية */}
            <section className="space-y-2.5 border-t pt-4" style={{ borderColor: 'var(--rf-border)' }}>
              <h3 className="font-heading text-sm font-bold text-[var(--rf-accent)]">3. ذاكرة رفيق الحية</h3>
              <div
                className="rounded-xl p-3.5 border text-xs leading-relaxed"
                style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
              >
                {state.memory
                  ? state.memory
                  : 'تتكوّن الذاكرة بصمت تلقائياً مع كل رسالة حقيقية (20 حرفاً فأكثر).'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    void handleSend('memory_opinion');
                  }}
                  className="rafeeq-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold"
                >
                  اسمع، أبغى رأيك بشخصيتي
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeState({ ...state, memory: '' });
                    onNotify('success', 'تم تصفير ذاكرة رفيق الحية.');
                  }}
                  className="rafeeq-btn-soft rounded-xl px-3.5 py-2 text-xs font-bold"
                >
                  تصفير الذاكرة
                </button>
              </div>
            </section>

            {/* 4. تسليم الجلسة (Handoff) */}
            <section className="space-y-2.5 border-t pt-4" style={{ borderColor: 'var(--rf-border)' }}>
              <h3 className="font-heading text-sm font-bold text-[var(--rf-accent)]">4. تسليم الجلسة</h3>
              <button
                type="button"
                disabled={handoffLoading}
                onClick={handleGenerateHandoff}
                className="rafeeq-btn-soft w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold"
              >
                {handoffLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>توليد مذكرة تسليم جاهزة للنسخ</span>
              </button>

              {handoffMemo && (
                <div className="space-y-2">
                  <div
                    className="rounded-xl p-3.5 border rafeeq-free-prose text-xs"
                    style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                  >
                    {handoffMemo}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(handoffMemo)}
                    className="rafeeq-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    نسخ مذكرة التسليم
                  </button>
                </div>
              )}
            </section>
          </aside>
          <button
            type="button"
            className="flex-1 cursor-default"
            aria-label="إغلاق الدرج"
            onClick={() => setSettingsOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
