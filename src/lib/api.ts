import type { AiPreferences, StageKey, TelegramSortMode } from '../types';

async function readJsonOrThrow<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({} as any));
  if (!res.ok) {
    throw new Error(data?.error || `تعذّر إتمام الطلب (رمز ${res.status}).`);
  }
  return data as T;
}

export async function extractMediaAndPurge(
  file: File,
  prefs: AiPreferences
): Promise<{ text: string; fileName: string; usedFfmpeg?: boolean; purged?: boolean }> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('preferredModel', prefs.preferredModel);
  fd.append('autoFallback', String(prefs.autoFallback));
  const res = await fetch('/api/media/extract-and-purge', { method: 'POST', body: fd });
  return readJsonOrThrow(res);
}

export async function extractHandout(
  file: File,
  prefs: AiPreferences
): Promise<{ text: string; fileName: string; kind?: string }> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('preferredModel', prefs.preferredModel);
  fd.append('autoFallback', String(prefs.autoFallback));
  const res = await fetch('/api/handout/extract', { method: 'POST', body: fd });
  return readJsonOrThrow(res);
}

export async function runChapterStage(
  payload: {
    stage: StageKey;
    chapterTitle: string;
    rawContent: string;
    coveredTopicsSummary?: string;
    existingExplanation?: string;
  },
  prefs: AiPreferences
): Promise<{ data: any; modelUsed?: string }> {
  const res = await fetch('/api/chapter/stage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      preferredModel: prefs.preferredModel,
      autoFallback: prefs.autoFallback,
    }),
  });
  return readJsonOrThrow(res);
}

export async function organizeTelegramContent(
  payload: {
    rawText: string;
    sourceLabel: string;
    mode: TelegramSortMode;
    existingTopics: string[];
    bookletDigest: string;
  },
  prefs: AiPreferences
): Promise<{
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
  modelUsed?: string;
}> {
  const res = await fetch('/api/telegram/organize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      preferredModel: prefs.preferredModel,
      autoFallback: prefs.autoFallback,
    }),
  });
  return readJsonOrThrow(res);
}

export async function generateBulkQuiz(
  payload: { bookletContext: string; existingStems: string[]; count?: number },
  prefs: AiPreferences
): Promise<{
  questions: Array<{
    topic: string;
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    quickRule: string;
    trap?: string;
  }>;
}> {
  const res = await fetch('/api/quiz/bulk-generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      preferredModel: prefs.preferredModel,
      autoFallback: prefs.autoFallback,
    }),
  });
  return readJsonOrThrow(res);
}

export async function askRafeeqQuestion(
  payload: {
    question: string;
    bookletContext: string;
    scopeLabel: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
  },
  prefs: AiPreferences
): Promise<{
  answer: string;
  sourceBadge: 'chapter' | 'approved';
  citations: Array<{ title: string; url: string }>;
}> {
  const res = await fetch('/api/chapter/ask-me', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      preferredModel: prefs.preferredModel,
      autoFallback: prefs.autoFallback,
    }),
  });
  return readJsonOrThrow(res);
}

export async function enrichAskMe(
  payload: { topic: string; bookletContext: string },
  prefs: AiPreferences
): Promise<{
  items: Array<{
    title: string;
    detail: string;
    sourceRef: string;
    whyImportant: string;
    mcq: {
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      quickRule: string;
    };
  }>;
}> {
  const res = await fetch('/api/ask-me/enrich', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      preferredModel: prefs.preferredModel,
      autoFallback: prefs.autoFallback,
    }),
  });
  return readJsonOrThrow(res);
}

export async function sendFreeRafeeqMessage(
  payload: {
    message: string;
    action: string;
    persona: string;
    skills: Record<string, boolean>;
    memory: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    targetText?: string;
    files?: File[];
  },
  prefs: AiPreferences
): Promise<{ reply: string; updatedMemory: string; modelUsed?: string }> {
  const fd = new FormData();
  fd.append('message', payload.message);
  fd.append('action', payload.action);
  fd.append('persona', payload.persona);
  fd.append('skills', JSON.stringify(payload.skills));
  fd.append('memory', payload.memory);
  fd.append('history', JSON.stringify(payload.history));
  fd.append('preferredModel', prefs.preferredModel);
  fd.append('autoFallback', String(prefs.autoFallback));
  if (payload.targetText) fd.append('targetText', payload.targetText);
  if (payload.files?.length) {
    for (const f of payload.files.slice(0, 8)) {
      fd.append('files', f);
    }
  }
  const res = await fetch('/api/free-rafeeq/chat', { method: 'POST', body: fd });
  return readJsonOrThrow(res);
}

export async function requestFreeRafeeqTts(text: string): Promise<{ mimeType: string; data: string }> {
  const res = await fetch('/api/free-rafeeq/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return readJsonOrThrow(res);
}

export async function requestFreeRafeeqHandoff(
  payload: { history: Array<{ role: 'user' | 'assistant'; text: string }>; memory: string },
  prefs: AiPreferences
): Promise<{ memo: string }> {
  const res = await fetch('/api/free-rafeeq/handoff', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      preferredModel: prefs.preferredModel,
      autoFallback: prefs.autoFallback,
    }),
  });
  return readJsonOrThrow(res);
}
