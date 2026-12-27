import type { QuizQuestion, TelegramBooklet } from '../types';

const DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;
const QUESTION_PREFIX_RE = /^(?:(?:السؤال|سؤال|س)\s*\d*\s*[:.\-–ـ)]?\s*|\d+\s*[:.\-–)]\s*)/i;
const TOPIC_PREFIX_RE = /^(?:باب|كتاب|فصل|قسم|موضوع|مسائل|مبحث|درس|الوحدة)\s+/i;

export function normalizeArabic(input: string): string {
  return (input || '')
    .replace(DIACRITICS_RE, '')
    .replace(QUESTION_PREFIX_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ؤئ]/g, 'ء')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function extractDigitsFingerprint(input: string): string {
  const converted = (input || '').replace(/[٠-٩]/g, (d) =>
    String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  );
  const matches = converted.match(/\d+/g);
  return matches ? matches.join('-') : '';
}

function tokenSet(norm: string): Set<string> {
  return new Set(norm.split(' ').filter((w) => w.length >= 2));
}

export function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function isDuplicateQuestion(aText: string, bText: string): boolean {
  const digitsA = extractDigitsFingerprint(aText);
  const digitsB = extractDigitsFingerprint(bText);
  // Different numbers mean different legal/math questions (e.g. nisab / percentages)
  if (digitsA !== digitsB) return false;

  const normA = normalizeArabic(aText);
  const normB = normalizeArabic(bText);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  return jaccardSimilarity(normA, normB) >= 0.9;
}

export function dedupeQuestions(questions: QuizQuestion[]): QuizQuestion[] {
  const kept: QuizQuestion[] = [];
  for (const q of questions) {
    if (!q?.question?.trim()) continue;
    const dup = kept.some((existing) => isDuplicateQuestion(existing.question, q.question));
    if (!dup) kept.push(q);
  }
  return kept;
}

export function normalizeTopicKey(topic: string): string {
  let cleaned = (topic || '').replace(DIACRITICS_RE, '').trim();
  // Strip common prefixes repeatedly
  for (let i = 0; i < 2; i++) {
    cleaned = cleaned.replace(TOPIC_PREFIX_RE, '').trim();
  }
  cleaned = cleaned
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ؤئ]/g, 'ء')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return cleaned || 'عام';
}

export function mergeTelegramBooklets(
  existing: TelegramBooklet[],
  incoming: Array<{
    topic: string;
    summary: string;
    keyPoints: string[];
    definitions: Array<{ term: string; definition: string }>;
    markdown: string;
  }>,
  sourceLabel: string
): TelegramBooklet[] {
  const next = [...existing];
  const now = Date.now();

  for (const item of incoming) {
    if (!item?.topic?.trim()) continue;
    const key = normalizeTopicKey(item.topic);
    const idx = next.findIndex((b) => normalizeTopicKey(b.topic) === key || b.topicKey === key);

    if (idx === -1) {
      next.unshift({
        id: crypto.randomUUID(),
        topic: item.topic.trim(),
        topicKey: key,
        sourceLabel: sourceLabel || 'ملف تيليجرام',
        summary: item.summary || '',
        keyPoints: Array.isArray(item.keyPoints) ? item.keyPoints.filter(Boolean) : [],
        definitions: Array.isArray(item.definitions) ? item.definitions.filter((d) => d?.term) : [],
        markdown: item.markdown || '',
        updatedAt: now,
      });
    } else {
      const current = next[idx];
      const existingPoints = new Set(current.keyPoints.map(normalizeArabic));
      const newPoints = (item.keyPoints || []).filter(
        (p) => p && !existingPoints.has(normalizeArabic(p))
      );

      const existingTerms = new Set(current.definitions.map((d) => normalizeArabic(d.term)));
      const newDefs = (item.definitions || []).filter(
        (d) => d?.term && !existingTerms.has(normalizeArabic(d.term))
      );

      const additionMd = (item.markdown || item.summary || '').trim();
      const mergedMarkdown = additionMd
        ? `${current.markdown}\n\n### إضافات جديدة مرتّبة\n\n${additionMd}`
        : current.markdown;

      next[idx] = {
        ...current,
        sourceLabel: current.sourceLabel.includes(sourceLabel)
          ? current.sourceLabel
          : `${current.sourceLabel} · ${sourceLabel}`,
        summary: current.summary || item.summary || '',
        keyPoints: [...current.keyPoints, ...newPoints],
        definitions: [...current.definitions, ...newDefs],
        markdown: mergedMarkdown,
        updatedAt: now,
      };
    }
  }

  return next;
}

export function seededShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatArabicDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function parseTelegramJsonLocal(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    const out: string[] = [];
    if (parsed?.name && typeof parsed.name === 'string') {
      out.push(`اسم المصدر: ${parsed.name}`);
    }
    const messages = Array.isArray(parsed?.messages)
      ? parsed.messages
      : Array.isArray(parsed)
        ? parsed
        : [];
    for (const msg of messages) {
      if (!msg || typeof msg !== 'object') continue;
      let text = '';
      if (typeof msg.text === 'string') {
        text = msg.text.trim();
      } else if (Array.isArray(msg.text)) {
        text = msg.text
          .map((p: unknown) =>
            typeof p === 'string'
              ? p
              : typeof (p as any)?.text === 'string'
                ? (p as any).text
                : ''
          )
          .join('')
          .trim();
      } else if (typeof msg.caption === 'string') {
        text = msg.caption.trim();
      }
      if (!text) continue;
      const date = typeof msg.date === 'string' ? msg.date.slice(0, 10) : '';
      const from = typeof msg.from === 'string' ? msg.from : '';
      const head = [date, from].filter(Boolean).join(' — ');
      out.push(head ? `[${head}]\n${text}` : text);
    }
    return out.length > 0 ? out.join('\n\n---\n\n') : raw;
  } catch {
    return raw;
  }
}

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rf_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function isAudioOrVideoFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return (
    type.startsWith('audio/') ||
    type.startsWith('video/') ||
    /\.(mp3|m4a|ogg|wav|aac|flac|opus|mp4|webm|mov|mkv)$/.test(name)
  );
}
