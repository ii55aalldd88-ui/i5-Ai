import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const UPLOAD_DIR = path.join(os.tmpdir(), 'rafeeq-uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ================================================================
// نماذج Gemini وسلاسل التوجيه المرنة
// ================================================================
const PRIMARY_MODEL = 'gemini-2.5-flash';
const FALLBACK_MODEL = 'gemini-2.5-pro';
const FAST_FALLBACK_MODEL = 'gemini-2.5-flash-lite';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const ALLOWED_MODELS = new Set<string>([
  PRIMARY_MODEL,
  FALLBACK_MODEL,
  FAST_FALLBACK_MODEL,
]);

const MODEL_CHAIN = [PRIMARY_MODEL, FALLBACK_MODEL, FAST_FALLBACK_MODEL];
const FAST_MODEL_CHAIN = [FAST_FALLBACK_MODEL, PRIMARY_MODEL, FALLBACK_MODEL];
const DEEP_MODEL_CHAIN = [FALLBACK_MODEL, PRIMARY_MODEL, FAST_FALLBACK_MODEL];

function resolveModelChain(
  baseChain: string[],
  preferredModel?: unknown,
  autoFallback?: unknown
): string[] {
  const pref = typeof preferredModel === 'string' && ALLOWED_MODELS.has(preferredModel)
    ? preferredModel
    : 'auto';
  const allowFallback = autoFallback !== false;

  if (pref === 'auto') return [...baseChain];
  if (!allowFallback) return [pref];
  return [pref, ...baseChain.filter((m) => m !== pref)];
}

function getApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();
}

let cachedKey = '';
let standardAi: GoogleGenAI | null = null;
let v1betaAi: GoogleGenAI | null = null;

function getClients(): { ai: GoogleGenAI; audioAi: GoogleGenAI } {
  const key = getApiKey();
  if (!key) {
    throw new Error('مفتاح Gemini API غير مهيّأ على الخادم. أضف المفتاح في لوحة Settings > Secrets بالمنصة ثم أعد المحاولة.');
  }
  if (key !== cachedKey || !standardAi || !v1betaAi) {
    cachedKey = key;
    standardAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    v1betaAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return { ai: standardAi, audioAi: v1betaAi };
}

// ================================================================
// أدوات الأمان وتنظيف النصوص والملفات المؤقتة
// ================================================================
function scrubSecrets(input: unknown): string {
  const text = input instanceof Error ? input.message : String(input ?? '');
  return text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, '$1[REDACTED]');
}

function safeUnlink(filePath?: string | null): void {
  if (!filePath) return;
  try {
    const resolved = path.resolve(filePath);
    if (resolved.startsWith(path.resolve(UPLOAD_DIR) + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // ignore cleanup failures
  }
}

function safeRmDir(dirPath?: string | null): void {
  if (!dirPath) return;
  try {
    const resolved = path.resolve(dirPath);
    if (resolved.startsWith(path.resolve(UPLOAD_DIR) + path.sep) && fs.existsSync(resolved)) {
      fs.rmSync(resolved, { recursive: true, force: true });
    }
  } catch {
    // ignore cleanup failures
  }
}

function friendlyArabicError(err: unknown): string {
  const raw = scrubSecrets(err);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return 'تعذّر التحقق من مفتاح Gemini API. يرجى التحقق من المفتاح في لوحة Settings > Secrets بالمنصة.';
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('429')) {
    return 'تم تجاوز حصة الاستهلاك للنموذج الحالي. بدّل النموذج من صفحة الضبط والإعدادات أو تحقّق من باقة المفتاح في Settings > Secrets.';
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return 'انتهت مهلة الاتصال بالخادم أثناء المعالجة. حاول مرة أخرى أو قسّم الملف إلى أجزاء أصغر.';
  }
  return raw || 'حدث خطأ غير متوقع أثناء المعالجة.';
}

function parseJsonSafe<T>(rawText: string, fallback: T): T {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // continue
      }
    }
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(cleaned.slice(firstBracket, lastBracket + 1)) as T;
      } catch {
        // continue
      }
    }
    return fallback;
  }
}

function extractCitations(interaction: any): Array<{ title: string; url: string }> {
  const seen = new Set<string>();
  const citations: Array<{ title: string; url: string }> = [];
  for (const step of interaction?.steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step?.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block?.annotations ?? []) {
            if (ann?.type === 'url_citation' && typeof ann?.url === 'string') {
              const url = ann.url.trim();
              if (/^https?:\/\//i.test(url) && !seen.has(url)) {
                seen.add(url);
                citations.push({
                  title: (typeof ann.title === 'string' && ann.title.trim()) || url,
                  url,
                });
              }
            }
          }
        }
      }
    }
  }
  return citations.slice(0, 8);
}

// ================================================================
// التعليمات الأساسية للذكاء الاصطناعي (Prompts)
// ================================================================
const ANTI_REPETITION_CORE =
  'أنت رفيق، المعلم الذكي المتخصص في اختبارات قياس (الرخصة المهنية — التربية الإسلامية 2 والتخصصات الشرعية) وبناء المحتوى التعليمي الخالي من التكرار. لكل قسم وظيفة مستقلة ومكمّلة للآخر؛ يُمنع إعادة نفس المعلومة بين الأقسام. التزم بدقة المصطلحات الشرعية والعلمية والوضوح في العرض.';

const STRICT_FIQH_QIYAS_RULES = `التزم بالقواعد الفقهية الصارمة التالية بلا أي تساهل:
1. يمنع التخمين تماماً؛ إذا لم تكن متأكداً بنسبة 100% من صحة السؤال أو الإجابة، أو كان السؤال مبتوراً أو غامضاً أو ينقصه خيار أو سياق، ضعه فوراً في flaggedQuestions مع doubtReason وfiqhRuleNote وstatus (incomplete | doubtful | wrong_answer).
2. المرجع الأول هو الملزمة الرئيسية المرفقة إن وُجدت (bookletDigest).
3. المرجع الثاني عند عدم ذكر المسألة في الملزمة هو المذهب الحنبلي والقول الراجح المعتمد في اختبارات قياس ومصادر turath.io المعتمدة (المغني، كشاف القناع، الروض المربع، زاد المستقنع، الإنصاف).
4. اكتب الإجابات والتعليلات بلغة عربية واضحة ومباشرة خالية من الحشو.`;

const FREE_UNSLOP_CORE = `أنت رفيق الحر؛ تكلّم كإنسان ذكي رزين سريع البديهة باللهجة البيضاء السعودية الراقية أو فصحى ناعمة سلسة حسب السياق.
القوانين الصارمة (مخالفتها مرفوضة تماماً):
- ممنوع الديباجات الآلية تماماً مثل: بالتأكيد، إليك الرد، بالطبع، يسعدني، بناءً على ما ذكرت، أتمنى أن يكون ذلك مفيداً، أهلاً بك، حسنًا.
- ممنوع القوائم النقطية أو الشرطات في بداية الأسطر أو التعداد الرقمي (1. 2. 3.).
- ممنوع الأقواس ( ) أو [ ] أو النجوم ** أو تنسيق الماركداون العريض.
- اكتب فقرات بشرية متصلة دافئة ومنسابة فقط.
- ادخل في صلب الفكرة مباشرة من أول كلمة.`;

const ROBOTIC_OPENINGS_RE =
  /^(?:بالتأكيد|بالطبع|إليك\s+الرد|إليك|يسعدني|بناءً\s+على\s+ما\s+ذكرت|بناء\s+على\s+ما\s+ذكرت|أتمنى\s+أن\s+يكون\s+ذلك\s+مفيداً|أهلاً\s+بك|حسناً|حسنا|طيب)[\s،,:\.!—-]+/i;

function sanitizeFreeProse(raw: string): string {
  let text = (raw || '').replace(/\r\n/g, '\n').trim();
  // Remove bold/italic markdown markers and headings
  text = text.replace(/\*\*/g, '').replace(/\*/g, '').replace(/^#+\s*/gm, '');
  // Remove brackets and parentheses while keeping inner words readable
  text = text.replace(/[()[\]{}]/g, ' ');
  // Convert bullet or numbered lines into continuous sentences
  const rawLines = text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-•*–—]+|\d+[.)\-–])\s+/, '').trim())
    .filter(Boolean);

  // Merge overly fragmented single-sentence lines while preserving natural paragraphs
  const mergedParagraphs: string[] = [];
  let buffer = '';
  for (const line of rawLines) {
    if (!buffer) {
      buffer = line;
    } else if (buffer.length < 180) {
      buffer += ' ' + line;
    } else {
      mergedParagraphs.push(buffer);
      buffer = line;
    }
  }
  if (buffer) mergedParagraphs.push(buffer);

  text = mergedParagraphs
    .join('\n\n')
    .replace(/\s{2,}/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\s+([،.؟!؛:])/g, '$1')
    .trim();

  // Strip robotic opening phrases (up to 2 passes)
  text = text.replace(ROBOTIC_OPENINGS_RE, '').replace(ROBOTIC_OPENINGS_RE, '').trim();
  // Strip closing fluff
  text = text.replace(/\s*(?:أتمنى\s+أن\s+يكون\s+ذلك\s+مفيداً|إذا\s+احتجت\s+أي\s+مساعدة\s+أخرى.*|لا\s+تتردد\s+في\s+السؤال.*)\.?$/i, '').trim();
  return text;
}

// ================================================================
// دالة الاستدعاء المرنة مع السلسلة الاحتياطية والمهلات
// ================================================================
type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

interface CallOptions {
  baseChain: string[];
  preferredModel?: unknown;
  autoFallback?: unknown;
  input: any;
  systemInstruction?: string;
  thinkingLevel?: ThinkingLevel;
  temperature?: number;
  responseFormat?: any;
  tools?: any[];
  hasMedia?: boolean;
  useAudioClient?: boolean;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout: انتهت مهلة الانتظار للنموذج')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGeminiChain(opts: CallOptions): Promise<{ interaction: any; modelUsed: string }> {
  const { ai, audioAi } = getClients();
  const client = opts.useAudioClient ? audioAi : ai;
  const chain = resolveModelChain(opts.baseChain, opts.preferredModel, opts.autoFallback);

  const timeoutMs = opts.hasMedia
    ? 120_000
    : opts.thinkingLevel === 'minimal' || opts.thinkingLevel === 'low'
      ? 45_000
      : 80_000;

  let lastError: unknown = null;

  for (const model of chain) {
    const attemptVariants: Array<{ includeThinking: boolean; includeTemp: boolean; includeTools: boolean }> = [
      { includeThinking: Boolean(opts.thinkingLevel), includeTemp: opts.temperature !== undefined, includeTools: Boolean(opts.tools?.length) },
      { includeThinking: false, includeTemp: opts.temperature !== undefined, includeTools: Boolean(opts.tools?.length) },
      { includeThinking: false, includeTemp: false, includeTools: Boolean(opts.tools?.length) },
    ];
    if (opts.tools?.length) {
      attemptVariants.push({ includeThinking: false, includeTemp: false, includeTools: false });
    }

    // Deduplicate identical configs
    const seenCfg = new Set<string>();
    for (const v of attemptVariants) {
      const cfgKey = `${v.includeThinking}:${v.includeTemp}:${v.includeTools}`;
      if (seenCfg.has(cfgKey)) continue;
      seenCfg.add(cfgKey);

      const genCfg: Record<string, any> = {};
      if (v.includeThinking && opts.thinkingLevel) {
        genCfg.thinking_level = opts.thinkingLevel;
      }
      if (v.includeTemp && opts.temperature !== undefined) {
        genCfg.temperature = opts.temperature;
      }

      const payload: Record<string, any> = {
        model,
        input: opts.input,
        store: false,
      };
      if (opts.systemInstruction) payload.system_instruction = opts.systemInstruction;
      if (Object.keys(genCfg).length > 0) payload.generation_config = genCfg;
      if (opts.responseFormat) payload.response_format = opts.responseFormat;
      if (v.includeTools && opts.tools?.length) payload.tools = opts.tools;

      try {
        const interaction = await withTimeout(
          (client.interactions as any).create(payload),
          timeoutMs
        );
        return { interaction, modelUsed: model };
      } catch (err) {
        lastError = err;
        const msg = scrubSecrets(err).toLowerCase();
        // If error is clearly due to unsupported config param, try next variant on same model
        const isConfigRejection =
          msg.includes('thinking_level') ||
          msg.includes('thinking') ||
          msg.includes('temperature') ||
          msg.includes('invalid_argument') ||
          msg.includes('unsupported') ||
          msg.includes('google_search');
        if (isConfigRejection) {
          continue;
        }
        // If quota / 429 / 404 / 503 / timeout -> move to next model in chain
        break;
      }
    }
  }

  throw lastError || new Error('تعذر الحصول على رد من نماذج الذكاء الاصطناعي.');
}

// ================================================================
// إعداد Multer للرفع الآمن
// ================================================================
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 12).replace(/[^a-zA-Z0-9.]/g, '');
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const uploadAudio65 = multer({ storage, limits: { fileSize: 65 * 1024 * 1024 } });
const uploadMedia160 = multer({ storage, limits: { fileSize: 160 * 1024 * 1024 } });
const uploadHandout65 = multer({ storage, limits: { fileSize: 65 * 1024 * 1024 } });
const uploadFreeMulti = multer({ storage, limits: { fileSize: 65 * 1024 * 1024, files: 8 } });

// ================================================================
// تحليل ملفات JSON / TXT المُصدَّرة من تيليجرام
// ================================================================
function extractTelegramJsonText(raw: string): string {
  const parsed = JSON.parse(raw);
  const lines: string[] = [];
  if (parsed?.name && typeof parsed.name === 'string') {
    lines.push(`اسم المصدر: ${parsed.name}`);
  }
  const messages = Array.isArray(parsed?.messages)
    ? parsed.messages
    : Array.isArray(parsed)
      ? parsed
      : [];

  for (const msg of messages) {
    if (!msg || typeof msg !== 'object') continue;
    const rawText = msg.text;
    let body = '';
    if (typeof rawText === 'string') {
      body = rawText.trim();
    } else if (Array.isArray(rawText)) {
      body = rawText
        .map((part) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
        .join('')
        .trim();
    } else if (typeof msg.caption === 'string') {
      body = msg.caption.trim();
    } else if (typeof msg.content === 'string') {
      body = msg.content.trim();
    }
    if (!body) continue;
    const dateStr = typeof msg.date === 'string' ? msg.date.slice(0, 10) : '';
    const fromStr = typeof msg.from === 'string' ? msg.from : '';
    const prefix = [dateStr, fromStr].filter(Boolean).join(' — ');
    lines.push(prefix ? `[${prefix}]\n${body}` : body);
  }

  if (lines.length === 0) {
    return raw.slice(0, 200_000);
  }
  return lines.join('\n\n---\n\n').slice(0, 350_000);
}

// ================================================================
// مساعدات رفع الملفات إلى Gemini Files API
// ================================================================
async function uploadToGeminiAndWait(
  filePath: string,
  mimeType: string,
  displayName?: string
): Promise<{ name: string; uri: string; mimeType: string }> {
  const { audioAi } = getClients();
  const uploaded: any = await audioAi.files.upload({
    file: filePath,
    config: { mimeType, displayName: displayName || path.basename(filePath) },
  });

  let current = uploaded;
  const started = Date.now();
  while (current?.state === 'PROCESSING' && Date.now() - started < 110_000) {
    await new Promise((r) => setTimeout(r, 2000));
    current = await audioAi.files.get({ name: current.name });
  }
  if (current?.state === 'FAILED') {
    throw new Error('فشلت معالجة الملف الصوتي على خادم Gemini.');
  }
  return {
    name: current.name,
    uri: current.uri,
    mimeType: current.mimeType || mimeType,
  };
}

async function deleteGeminiFileSafe(name?: string | null): Promise<boolean> {
  if (!name) return false;
  try {
    const { audioAi } = getClients();
    await audioAi.files.delete({ name });
    return true;
  } catch {
    return false;
  }
}

async function isFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync('ffmpeg', ['-version'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

// ================================================================
// تطبيق Express
// ================================================================
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '35mb' }));
app.use(express.urlencoded({ extended: true, limit: '35mb' }));

// 1. GET /api/health
app.get('/api/health', async (_req: Request, res: Response) => {
  const hasKey = Boolean(getApiKey());
  const ffmpeg = await isFfmpegAvailable();
  res.json({
    ok: true,
    apiKeyConfigured: hasKey,
    ffmpegAvailable: ffmpeg,
    models: Array.from(ALLOWED_MODELS),
    ttsModel: TTS_MODEL,
  });
});

// 2. POST /api/audio/upload (65MB, انتظار ACTIVE, حذف محلي)
app.post('/api/audio/upload', uploadAudio65.single('file'), async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'لم يتم إرفاق أي ملف صوتي.' });
    return;
  }
  try {
    const mimeType = file.mimetype || 'audio/mpeg';
    const uploaded = await uploadToGeminiAndWait(file.path, mimeType, file.originalname);
    res.json({ ok: true, file: uploaded });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  } finally {
    safeUnlink(file.path);
  }
});

// 3. DELETE /api/audio/file
app.delete('/api/audio/file', async (req: Request, res: Response) => {
  const fileName = String(req.body?.name || req.query?.name || '').trim();
  if (!fileName) {
    res.status(400).json({ error: 'اسم الملف مطلوب.' });
    return;
  }
  const deleted = await deleteGeminiFileSafe(fileName);
  res.json({ ok: deleted, name: fileName });
});

// 4. POST /api/audio/purge-batch (حتى 24 ملفاً)
app.post('/api/audio/purge-batch', async (req: Request, res: Response) => {
  const namesRaw = Array.isArray(req.body?.names) ? req.body.names : [];
  const names: string[] = namesRaw
    .filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0)
    .slice(0, 24);

  const results = await Promise.all(
    names.map(async (name: string) => ({ name, deleted: await deleteGeminiFileSafe(name) }))
  );
  res.json({ ok: true, results });
});

// 5. POST /api/media/extract-and-purge (160MB, ffmpeg chunking أو fallback للرفع المباشر)
app.post('/api/media/extract-and-purge', uploadMedia160.single('file'), async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'لم يتم إرفاق أي ملف صوتي أو مرئي.' });
    return;
  }
  const preferredModel = req.body?.preferredModel;
  const autoFallback = req.body?.autoFallback !== 'false' && req.body?.autoFallback !== false;
  const chunkDir = path.join(UPLOAD_DIR, `chunks-${crypto.randomUUID()}`);
  let usedFfmpeg = false;
  let purged = false;

  try {
    const hasFfmpeg = await isFfmpegAvailable();
    const transcripts: string[] = [];
    let modelUsed = PRIMARY_MODEL;

    if (hasFfmpeg) {
      usedFfmpeg = true;
      fs.mkdirSync(chunkDir, { recursive: true });
      const pattern = path.join(chunkDir, 'part_%03d.mp3');
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i', file.path,
          '-vn',
          '-ac', '1',
          '-ar', '16000',
          '-b:a', '32k',
          '-f', 'segment',
          '-segment_time', '480',
          '-reset_timestamps', '1',
          pattern,
        ],
        { timeout: 120_000 }
      );

      const parts = fs
        .readdirSync(chunkDir)
        .filter((f) => f.endsWith('.mp3'))
        .sort()
        .slice(0, 16);

      if (parts.length === 0) {
        throw new Error('لم يُنتج التقطيع الصوتي أي مقاطع صالحة.');
      }

      for (let i = 0; i < parts.length; i++) {
        const partPath = path.join(chunkDir, parts[i]);
        let geminiName = '';
        try {
          const uploaded = await uploadToGeminiAndWait(partPath, 'audio/mpeg', `part_${i + 1}.mp3`);
          geminiName = uploaded.name;
          const result = await callGeminiChain({
            baseChain: MODEL_CHAIN,
            preferredModel,
            autoFallback,
            useAudioClient: true,
            hasMedia: true,
            thinkingLevel: 'low',
            systemInstruction:
              'فرّغ المحتوى الصوتي العربي بدقة عالية وأمانة علمية دون تلخيص مخل ودون حذف القيود أو الشروط أو الاستثناءات الفقهية. أخرج النص المفرغ مباشرة.',
            input: [
              { type: 'audio', uri: uploaded.uri, mime_type: uploaded.mimeType },
              { type: 'text', text: `فرّغ هذا المقطع الصوتي (جزء ${i + 1} من ${parts.length}) كاملاً بدقة.` },
            ],
          });
          modelUsed = result.modelUsed;
          const txt = (result.interaction?.output_text || '').trim();
          if (txt) transcripts.push(txt);
        } finally {
          if (geminiName) await deleteGeminiFileSafe(geminiName);
          safeUnlink(partPath);
        }
      }
      purged = true;
    } else {
      // Fallback: direct upload to Gemini Files API (or inline for small files)
      const stat = fs.statSync(file.path);
      const mimeType = file.mimetype || (file.originalname.toLowerCase().endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg');

      if (stat.size <= 14 * 1024 * 1024) {
        const b64 = fs.readFileSync(file.path).toString('base64');
        const result = await callGeminiChain({
          baseChain: MODEL_CHAIN,
          preferredModel,
          autoFallback,
          hasMedia: true,
          thinkingLevel: 'low',
          systemInstruction:
            'فرّغ المحتوى الصوتي أو المرئي العربي بدقة عالية وأمانة علمية دون تلخيص مخل ودون حذف القيود أو الشروط أو الاستثناءات. أخرج النص المفرغ مباشرة.',
          input: [
            { type: mimeType.startsWith('video/') ? 'video' : 'audio', data: b64, mime_type: mimeType },
            { type: 'text', text: 'فرّغ هذا الملف كاملاً بدقة.' },
          ],
        });
        modelUsed = result.modelUsed;
        const txt = (result.interaction?.output_text || '').trim();
        if (txt) transcripts.push(txt);
        purged = true;
      } else {
        let geminiName = '';
        try {
          const uploaded = await uploadToGeminiAndWait(file.path, mimeType, file.originalname);
          geminiName = uploaded.name;
          const result = await callGeminiChain({
            baseChain: MODEL_CHAIN,
            preferredModel,
            autoFallback,
            useAudioClient: true,
            hasMedia: true,
            thinkingLevel: 'low',
            systemInstruction:
              'فرّغ المحتوى الصوتي أو المرئي العربي بدقة عالية وأمانة علمية دون تلخيص مخل ودون حذف القيود أو الشروط أو الاستثناءات. أخرج النص المفرغ مباشرة.',
            input: [
              { type: mimeType.startsWith('video/') ? 'video' : 'audio', uri: uploaded.uri, mime_type: uploaded.mimeType },
              { type: 'text', text: 'فرّغ هذا الملف كاملاً بدقة.' },
            ],
          });
          modelUsed = result.modelUsed;
          const txt = (result.interaction?.output_text || '').trim();
          if (txt) transcripts.push(txt);
        } finally {
          if (geminiName) await deleteGeminiFileSafe(geminiName);
        }
        purged = true;
      }
    }

    res.json({
      ok: true,
      text: transcripts.join('\n\n').trim(),
      fileName: file.originalname,
      usedFfmpeg,
      purged,
      modelUsed,
    });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  } finally {
    safeRmDir(chunkDir);
    safeUnlink(file.path);
  }
});

// 6. POST /api/handout/extract (PDF, صور, TXT, MD, JSON تيليجرام)
app.post('/api/handout/extract', uploadHandout65.single('file'), async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'لم يتم إرفاق أي ملف.' });
    return;
  }
  const preferredModel = req.body?.preferredModel;
  const autoFallback = req.body?.autoFallback !== 'false' && req.body?.autoFallback !== false;
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  try {
    // Plain text / Markdown
    if (ext === '.txt' || ext === '.md' || mime === 'text/plain' || mime === 'text/markdown') {
      const text = fs.readFileSync(file.path, 'utf8').trim();
      res.json({ ok: true, text, fileName: file.originalname, kind: 'text' });
      return;
    }

    // Telegram exported JSON
    if (ext === '.json' || mime === 'application/json') {
      const raw = fs.readFileSync(file.path, 'utf8');
      const text = extractTelegramJsonText(raw);
      res.json({ ok: true, text, fileName: file.originalname, kind: 'telegram_json' });
      return;
    }

    // PDF or Image -> Gemini extraction
    const isImage = mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);
    const actualMime = isImage
      ? (mime.startsWith('image/') ? mime : `image/${ext === '.png' ? 'png' : ext === '.webp' ? 'webp' : 'jpeg'}`)
      : 'application/pdf';

    const stat = fs.statSync(file.path);
    let text = '';
    let modelUsed = PRIMARY_MODEL;

    if (stat.size <= 16 * 1024 * 1024) {
      const b64 = fs.readFileSync(file.path).toString('base64');
      const result = await callGeminiChain({
        baseChain: MODEL_CHAIN,
        preferredModel,
        autoFallback,
        hasMedia: true,
        thinkingLevel: 'low',
        systemInstruction:
          'استخرج كامل النص العربي والعلمي والأسئلة والخيارات والجداول من المستند أو الصورة بدقة تامة دون حذف أي قيد أو استثناء أو رمز. أعد النص منظماً كما هو.',
        input: [
          { type: isImage ? 'image' : 'document', data: b64, mime_type: actualMime },
          { type: 'text', text: 'استخرج كافة النصوص والأسئلة من هذا الملف بدقة عالية.' },
        ],
      });
      text = (result.interaction?.output_text || '').trim();
      modelUsed = result.modelUsed;
    } else {
      let geminiName = '';
      try {
        const uploaded = await uploadToGeminiAndWait(file.path, actualMime, file.originalname);
        geminiName = uploaded.name;
        const result = await callGeminiChain({
          baseChain: MODEL_CHAIN,
          preferredModel,
          autoFallback,
          useAudioClient: true,
          hasMedia: true,
          thinkingLevel: 'low',
          systemInstruction:
            'استخرج كامل النص العربي والعلمي والأسئلة والخيارات والجداول من المستند بدقة تامة دون حذف أي قيد أو استثناء.',
          input: [
            { type: isImage ? 'image' : 'document', uri: uploaded.uri, mime_type: uploaded.mimeType },
            { type: 'text', text: 'استخرج كافة النصوص والأسئلة من هذا الملف بدقة عالية.' },
          ],
        });
        text = (result.interaction?.output_text || '').trim();
        modelUsed = result.modelUsed;
      } finally {
        if (geminiName) await deleteGeminiFileSafe(geminiName);
      }
    }

    res.json({ ok: true, text, fileName: file.originalname, kind: isImage ? 'image' : 'pdf', modelUsed });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  } finally {
    safeUnlink(file.path);
  }
});

// 7. POST /api/chapter/stage (المراحل الخمس لخط الإعداد الخلفي)
app.post('/api/chapter/stage', async (req: Request, res: Response) => {
  const {
    stage,
    chapterTitle,
    rawContent,
    coveredTopicsSummary,
    existingExplanation,
    preferredModel,
    autoFallback,
  } = req.body || {};

  if (!stage || !rawContent || typeof rawContent !== 'string' || rawContent.trim().length < 10) {
    res.status(400).json({ error: 'محتوى الباب غير كافٍ للمعالجة.' });
    return;
  }

  const trimmedSource = rawContent.slice(0, 120_000);

  try {
    if (stage === 'explanation') {
      const schema = {
        type: 'object',
        properties: {
          definitions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                definition: { type: 'string' },
                constraint: { type: 'string' },
              },
              required: ['term', 'definition', 'constraint'],
            },
          },
          conceptMaps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                rootLabel: { type: 'string' },
                branches: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      items: { type: 'array', items: { type: 'string' } },
                      note: { type: 'string' },
                    },
                    required: ['label', 'items', 'note'],
                  },
                },
              },
              required: ['title', 'rootLabel', 'branches'],
            },
          },
          explanationMarkdown: { type: 'string' },
          coveredTopicsSummary: { type: 'string' },
        },
        required: ['definitions', 'conceptMaps', 'explanationMarkdown', 'coveredTopicsSummary'],
      };

      const { interaction, modelUsed } = await callGeminiChain({
        baseChain: MODEL_CHAIN,
        preferredModel,
        autoFallback,
        thinkingLevel: 'high',
        systemInstruction: `${ANTI_REPETITION_CORE}\nالمهمة: إنتاج المرحلة الأولى (الزبدة والمفاهيم والشرح العلمي الصافي المعياري 100%). يُمنع أي حديث عن أسلوب الأستاذ أو المحاضر. أخرج JSON مطابقاً للمخطط فقط:\n- definitions: 4 إلى 8 تعريفات دقيقة جداً مع حقل constraint يذكر القيد أو الشرط المحترز.\n- conceptMaps: 2 إلى 4 خرائط مفاهيم بصرية متشعبة بعقدة جذرية وفروع وعناصر.\n- explanationMarkdown: شرح علمي صافٍ ومنظم بعناوين وجداول وأسهم ⬅️ لبيان النتائج والأحكام.\n- coveredTopicsSummary: ملخص موجز للموضوعات التي تم تغطيتها لمنع تكرارها في المراحل اللاحقة.`,
        responseFormat: { type: 'text', mime_type: 'application/json', schema },
        input: `عنوان الباب: ${chapterTitle || 'باب دراسي'}\n\nالمادة الخام:\n${trimmedSource}`,
      });

      const data = parseJsonSafe(interaction?.output_text || '{}', {
        definitions: [],
        conceptMaps: [],
        explanationMarkdown: '',
        coveredTopicsSummary: '',
      });
      res.json({ ok: true, stage, data, modelUsed });
      return;
    }

    if (stage === 'subtleties') {
      const schema = {
        type: 'object',
        properties: {
          subtleties: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                category: { type: 'string' },
                subtleDetail: { type: 'string' },
                whyExamTestsIt: { type: 'string' },
                contrastNote: { type: 'string' },
              },
              required: ['title', 'category', 'subtleDetail', 'whyExamTestsIt', 'contrastNote'],
            },
          },
        },
        required: ['subtleties'],
      };

      const { interaction, modelUsed } = await callGeminiChain({
        baseChain: MODEL_CHAIN,
        preferredModel,
        autoFallback,
        thinkingLevel: 'high',
        systemInstruction: `${ANTI_REPETITION_CORE}\nالمهمة: إنتاج المرحلة الثانية (الصغائر والدقائق والقيود اللفظية). يُمنع تماماً تكرار ما سبق شرحه في:\n${coveredTopicsSummary || 'المرحلة الأولى'}\nاستخرج 6 إلى 12 دقيقة مجهرية واستثناء وقيود لفظية (مثل: بشرط، ما لم، إلا إذا، في غير) مع تصنيف كل منها بأحد القيم: شرط دقيق | استثناء خفي | قيد لفظي | أمر طارئ | ضابط قياس، ووضح whyExamTestsIt وcontrastNote (ما يظنه الطالب خطأً).`,
        responseFormat: { type: 'text', mime_type: 'application/json', schema },
        input: `عنوان الباب: ${chapterTitle || 'باب دراسي'}\n\nالمادة الخام:\n${trimmedSource}`,
      });

      const data = parseJsonSafe(interaction?.output_text || '{}', { subtleties: [] });
      res.json({ ok: true, stage, data, modelUsed });
      return;
    }

    if (stage === 'mental_links') {
      const schema = {
        type: 'object',
        properties: {
          comparisons: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                issue: { type: 'string' },
                itemA: { type: 'string' },
                itemB: { type: 'string' },
                decisiveDifference: { type: 'string' },
              },
              required: ['issue', 'itemA', 'itemB', 'decisiveDifference'],
            },
          },
          memoryCodes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                codePhrase: { type: 'string' },
                howItWorks: { type: 'string' },
              },
              required: ['title', 'codePhrase', 'howItWorks'],
            },
          },
          examAlerts: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['comparisons', 'memoryCodes', 'examAlerts'],
      };

      const { interaction, modelUsed } = await callGeminiChain({
        baseChain: MODEL_CHAIN,
        preferredModel,
        autoFallback,
        thinkingLevel: 'high',
        systemInstruction: `${ANTI_REPETITION_CORE}\nالمهمة: إنتاج المرحلة الثالثة (الربط الذهني والفروقات وشفرات الحفظ وتنبيهات الاختبار).\n- comparisons: 5 إلى 9 مقارنات حاسمة.\n- memoryCodes: 4 إلى 7 شفرات حفظ ذكية سهلة الاسترجاع.\n- examAlerts: 4 إلى 6 تنبيهات تبدأ كل واحدة حرفياً بالعبارة: "انتبه: هذا الموضع وارد في الاختبار حتى لو لم يذكره الأستاذ — ..."`,
        responseFormat: { type: 'text', mime_type: 'application/json', schema },
        input: `عنوان الباب: ${chapterTitle || 'باب دراسي'}\n\nالمادة الخام:\n${trimmedSource}`,
      });

      const data = parseJsonSafe(interaction?.output_text || '{}', {
        comparisons: [],
        memoryCodes: [],
        examAlerts: [],
      });
      res.json({ ok: true, stage, data, modelUsed });
      return;
    }

    if (stage === 'deductions') {
      const schema = {
        type: 'object',
        properties: {
          deductions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                ruleOrigin: { type: 'string' },
                compoundDeduction: { type: 'string' },
                qiyasTrap: { type: 'string' },
                mcq: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    explanation: { type: 'string' },
                    quickRule: { type: 'string' },
                  },
                  required: ['question', 'options', 'correctIndex', 'explanation', 'quickRule'],
                },
              },
              required: ['title', 'ruleOrigin', 'compoundDeduction', 'qiyasTrap', 'mcq'],
            },
          },
        },
        required: ['deductions'],
      };

      const { interaction, modelUsed } = await callGeminiChain({
        baseChain: DEEP_MODEL_CHAIN,
        preferredModel,
        autoFallback,
        thinkingLevel: 'high',
        systemInstruction: `${ANTI_REPETITION_CORE}\n${STRICT_FIQH_QIYAS_RULES}\nالمهمة: إنتاج المرحلة الرابعة (الاستنباطات الذكية العميقة). استخرج 5 إلى 7 استنباطات عميقة عبر ربط قاعدتين متفرقتين في المادة وكشف القيود المسكوت عنها ومناطق فخاخ قياس، مع سؤال سيناريو تطبيقي غير مباشر من 4 خيارات دقيقة لكل استنباط.`,
        responseFormat: { type: 'text', mime_type: 'application/json', schema },
        input: `عنوان الباب: ${chapterTitle || 'باب دراسي'}\n\nالمادة الخام:\n${trimmedSource}\n\nملخص ما سبق:\n${(existingExplanation || coveredTopicsSummary || '').slice(0, 8000)}`,
      });

      const data = parseJsonSafe(interaction?.output_text || '{}', { deductions: [] });
      res.json({ ok: true, stage, data, modelUsed });
      return;
    }

    if (stage === 'slides') {
      const schema = {
        type: 'object',
        properties: {
          slides: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                number: { type: 'integer' },
                kicker: { type: 'string' },
                title: { type: 'string' },
                bullets: { type: 'array', items: { type: 'string' } },
                keyTakeaway: { type: 'string' },
                memoryHook: { type: 'string' },
              },
              required: ['number', 'kicker', 'title', 'bullets', 'keyTakeaway', 'memoryHook'],
            },
          },
        },
        required: ['slides'],
      };

      const { interaction, modelUsed } = await callGeminiChain({
        baseChain: MODEL_CHAIN,
        preferredModel,
        autoFallback,
        thinkingLevel: 'medium',
        systemInstruction: `${ANTI_REPETITION_CORE}\nالمهمة: إنتاج المرحلة الخامسة (العرض السريع — الشرائح التعليمية). أنشئ 10 إلى 14 شريحة مراجعة سريعة، بحد أقصى 4 نقاط تلغرافية قصيرة لكل شريحة، مع الزبدة الحاسمة (keyTakeaway) ومفتاح التذكر (memoryHook).`,
        responseFormat: { type: 'text', mime_type: 'application/json', schema },
        input: `عنوان الباب: ${chapterTitle || 'باب دراسي'}\n\nالمادة الخام:\n${trimmedSource}`,
      });

      const data = parseJsonSafe(interaction?.output_text || '{}', { slides: [] });
      res.json({ ok: true, stage, data, modelUsed });
      return;
    }

    res.status(400).json({ error: 'مرحلة غير معروفة.' });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 8. POST /api/chapter/ask-me (أولوية الملزمة + google_search + citations)
app.post('/api/chapter/ask-me', async (req: Request, res: Response) => {
  const { question, bookletContext, history, scopeLabel, preferredModel, autoFallback } = req.body || {};
  if (!question || typeof question !== 'string' || !question.trim()) {
    res.status(400).json({ error: 'السؤال مطلوب.' });
    return;
  }

  const recentHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .map((m: any) => `${m.role === 'user' ? 'الطالب' : 'رفيق'}: ${String(m.text || '').slice(0, 1200)}`)
        .join('\n')
    : '';

  const systemInstruction = `${STRICT_FIQH_QIYAS_RULES}
بروتوكول الرد الإلزامي في أول سطر فقط:
- إذا كانت الإجابة موجودة ومغطاة في الملزمة المرفقة، ابدأ أول سطر حرفياً بـ: [SOURCE:CHAPTER]
- إذا لم تكن الإجابة في الملزمة واعتمدت على المصادر المعتمدة والمذهب الحنبلي وموقع turath.io، ابدأ أول سطر حرفياً بـ: [SOURCE:APPROVED]
ثم اكتب إجابة واضحة، مركزة، ومنظمة باللغة العربية السليمة دون حشو.`;

  const prompt = `النطاق المختار: ${scopeLabel || 'كل الملزمة الموحدة + المصادر المعتمدة'}

محتوى الملزمة المرجعي:
${String(bookletContext || 'لا يوجد محتوى مضاف حالياً في الملزمة.').slice(0, 70_000)}

${recentHistory ? `سياق المحادثة السابقة:\n${recentHistory}\n` : ''}
سؤال الطالب:
${question.trim()}`;

  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'medium',
      systemInstruction,
      tools: [{ type: 'google_search' }],
      input: prompt,
    });

    let answer = (interaction?.output_text || '').trim();
    let sourceBadge: 'chapter' | 'approved' = 'approved';

    if (/^\s*\[SOURCE:CHAPTER\]/i.test(answer)) {
      sourceBadge = 'chapter';
      answer = answer.replace(/^\s*\[SOURCE:CHAPTER\]\s*/i, '').trim();
    } else if (/^\s*\[SOURCE:APPROVED\]/i.test(answer)) {
      sourceBadge = 'approved';
      answer = answer.replace(/^\s*\[SOURCE:APPROVED\]\s*/i, '').trim();
    } else if (bookletContext && String(bookletContext).trim().length > 60 && !extractCitations(interaction).length) {
      sourceBadge = 'chapter';
    }

    const citations = extractCitations(interaction);
    res.json({ ok: true, answer, sourceBadge, citations, modelUsed });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 9. POST /api/ask-me/enrich (اللمبة الذكية 💡)
app.post('/api/ask-me/enrich', async (req: Request, res: Response) => {
  const { topic, bookletContext, preferredModel, autoFallback } = req.body || {};
  const schema = {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            detail: { type: 'string' },
            sourceRef: { type: 'string' },
            whyImportant: { type: 'string' },
            mcq: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                correctIndex: { type: 'integer' },
                explanation: { type: 'string' },
                quickRule: { type: 'string' },
              },
              required: ['question', 'options', 'correctIndex', 'explanation', 'quickRule'],
            },
          },
          required: ['title', 'detail', 'sourceRef', 'whyImportant', 'mcq'],
        },
      },
    },
    required: ['items'],
  };

  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: DEEP_MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'high',
      systemInstruction: `${STRICT_FIQH_QIYAS_RULES}\nأنت في وضع اللمبة الذكية لإثراء الملزمة. هات 2 إلى 3 مسائل دقيقة جداً وغير مذكورة في الملزمة المرفقة من المذهب الحنبلي المعتمد ومصادر التراث (المغني، كشاف القناع، الروض المربع، زاد المستقنع، الإنصاف) تكون محتملة بقوة في اختبارات قياس، مع سؤال MCQ تطبيقي من 4 خيارات جاهز للإضافة إلى بنك التجميعات.`,
      responseFormat: { type: 'text', mime_type: 'application/json', schema },
      input: `الموضوع أو النطاق: ${topic || 'مسائل شرعية متفرقة للرخصة المهنية'}\n\nالموجود حالياً في الملزمة (تجنّب تكراره):\n${String(bookletContext || '').slice(0, 45_000)}`,
    });

    const data = parseJsonSafe(interaction?.output_text || '{}', { items: [] });
    res.json({ ok: true, items: data.items || [], modelUsed });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 10. POST /api/chapter/quiz
app.post('/api/chapter/quiz', async (req: Request, res: Response) => {
  const { chapterTitle, content, count, preferredModel, autoFallback } = req.body || {};
  const qCount = Math.min(Math.max(Number(count) || 8, 3), 20);
  const schema = {
    type: 'object',
    properties: {
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
            explanation: { type: 'string' },
            quickRule: { type: 'string' },
            trap: { type: 'string' },
          },
          required: ['topic', 'question', 'options', 'correctIndex', 'explanation', 'quickRule', 'trap'],
        },
      },
    },
    required: ['questions'],
  };

  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'medium',
      systemInstruction: `${ANTI_REPETITION_CORE}\n${STRICT_FIQH_QIYAS_RULES}\nولّد ${qCount} سؤال اختيار من متعدد (4 خيارات دقيقة) بمستوى اختبارات قياس، مع التركيز على الدقائق والقيود والاستنباطات لا الأسئلة السطحية.`,
      responseFormat: { type: 'text', mime_type: 'application/json', schema },
      input: `الباب: ${chapterTitle || 'مادة دراسية'}\n\nالمحتوى:\n${String(content || '').slice(0, 60_000)}`,
    });
    const data = parseJsonSafe(interaction?.output_text || '{}', { questions: [] });
    res.json({ ok: true, questions: data.questions || [], modelUsed });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 11. POST /api/quiz/bulk-generate
app.post('/api/quiz/bulk-generate', async (req: Request, res: Response) => {
  const { bookletContext, existingStems, count, preferredModel, autoFallback } = req.body || {};
  const qCount = Math.min(Math.max(Number(count) || 10, 4), 20);
  const schema = {
    type: 'object',
    properties: {
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
            explanation: { type: 'string' },
            quickRule: { type: 'string' },
            trap: { type: 'string' },
          },
          required: ['topic', 'question', 'options', 'correctIndex', 'explanation', 'quickRule', 'trap'],
        },
      },
    },
    required: ['questions'],
  };

  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'medium',
      systemInstruction: `${ANTI_REPETITION_CORE}\n${STRICT_FIQH_QIYAS_RULES}\nولّد ${qCount} سؤال قياس جديد كلياً غير مكرر من محتوى الملزمة، وتجنب الأسئلة الموجودة مسبقاً.`,
      responseFormat: { type: 'text', mime_type: 'application/json', schema },
      input: `المحتوى المرجعي:\n${String(bookletContext || '').slice(0, 65_000)}\n\nأسئلة موجودة (لا تكررها):\n${Array.isArray(existingStems) ? existingStems.slice(0, 60).join('\n- ') : ''}`,
    });
    const data = parseJsonSafe(interaction?.output_text || '{}', { questions: [] });
    res.json({ ok: true, questions: data.questions || [], modelUsed });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 12. POST /api/tajmiat/audit (حتى 25 سؤالاً)
app.post('/api/tajmiat/audit', async (req: Request, res: Response) => {
  const { questions, bookletDigest, preferredModel, autoFallback } = req.body || {};
  const list = Array.isArray(questions) ? questions.slice(0, 25) : [];
  if (list.length === 0) {
    res.json({ ok: true, passedIds: [], flagged: [] });
    return;
  }

  const schema = {
    type: 'object',
    properties: {
      passedIds: { type: 'array', items: { type: 'string' } },
      flagged: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            status: { type: 'string' },
            doubtReason: { type: 'string' },
            fiqhRuleNote: { type: 'string' },
          },
          required: ['id', 'status', 'doubtReason', 'fiqhRuleNote'],
        },
      },
    },
    required: ['passedIds', 'flagged'],
  };

  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: DEEP_MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'high',
      systemInstruction: `${STRICT_FIQH_QIYAS_RULES}\nدقّق كل سؤال بدقة متناهية. أي سؤال يقيني 100% ومكتمل وصحيح الإجابة ضع معرفه في passedIds. أي سؤال مبتور أو مشكوك فيه أو إجابته خاطئة ضعه في flagged مع status (incomplete | doubtful | wrong_answer).`,
      responseFormat: { type: 'text', mime_type: 'application/json', schema },
      input: `مرجع الملزمة الرئيسية:\n${String(bookletDigest || 'لا يوجد').slice(0, 30_000)}\n\nالأسئلة المطلوب تدقيقها:\n${JSON.stringify(list)}`,
    });
    const data = parseJsonSafe(interaction?.output_text || '{}', { passedIds: [], flagged: [] });
    res.json({ ok: true, passedIds: data.passedIds || [], flagged: data.flagged || [], modelUsed });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 13. POST /api/telegram/organize (ملفات تيليجرام المُصدَّرة مباشرة فقط — بدون روابط خارجية)
app.post('/api/telegram/organize', async (req: Request, res: Response) => {
  const {
    rawText,
    sourceLabel,
    mode,
    existingTopics,
    bookletDigest,
    preferredModel,
    autoFallback,
  } = req.body || {};

  if (!rawText || typeof rawText !== 'string' || rawText.trim().length < 8) {
    res.status(400).json({ error: 'محتوى ملف تيليجرام فارغ أو قصير جداً.' });
    return;
  }

  const sortMode = mode === 'notes' || mode === 'tajmiat' ? mode : 'auto';
  const schema = {
    type: 'object',
    properties: {
      booklets: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            summary: { type: 'string' },
            keyPoints: { type: 'array', items: { type: 'string' } },
            definitions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  term: { type: 'string' },
                  definition: { type: 'string' },
                },
                required: ['term', 'definition'],
              },
            },
            markdown: { type: 'string' },
          },
          required: ['topic', 'summary', 'keyPoints', 'definitions', 'markdown'],
        },
      },
      verifiedQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
            explanation: { type: 'string' },
            quickRule: { type: 'string' },
            trap: { type: 'string' },
          },
          required: ['topic', 'question', 'options', 'correctIndex', 'explanation', 'quickRule', 'trap'],
        },
      },
      flaggedQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            status: { type: 'string' },
            doubtReason: { type: 'string' },
            fiqhRuleNote: { type: 'string' },
          },
          required: ['topic', 'question', 'options', 'status', 'doubtReason', 'fiqhRuleNote'],
        },
      },
    },
    required: ['booklets', 'verifiedQuestions', 'flaggedQuestions'],
  };

  const modeNote =
    sortMode === 'notes'
      ? 'ركز على تنظيم الفوائد والملاحظات في booklets (اترك الأسئلة فقط إن وُجدت واضحة).'
      : sortMode === 'tajmiat'
        ? 'ركز على تدقيق واستخراج أسئلة التجميعات في verifiedQuestions وflaggedQuestions.'
        : 'وضع تلقائي شامل: نظّم الفوائد والملاحظات في booklets، ودقّق جميع الأسئلة لتصنيفها إلى verifiedQuestions (اليقينية 100%) وflaggedQuestions (المبتورة أو المشكوك فيها).';

  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: DEEP_MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'high',
      systemInstruction: `${ANTI_REPETITION_CORE}\n${STRICT_FIQH_QIYAS_RULES}\n${modeNote}\nإذا تشابه موضوع مع أحد الموضوعات الموجودة مسبقاً في existingTopics، استخدم نفس اسم الموضوع بالضبط لدمجه دون تكرار.`,
      responseFormat: { type: 'text', mime_type: 'application/json', schema },
      input: `تسمية المصدر: ${sourceLabel || 'ملف تيليجرام'}\nالموضوعات الموجودة مسبقاً:\n${Array.isArray(existingTopics) ? existingTopics.join(' | ') : 'لا يوجد'}\n\nمرجع الملزمة الرئيسية الأول للتدقيق:\n${String(bookletDigest || 'لا يوجد').slice(0, 35_000)}\n\nالمحتوى المستخرج من ملف تيليجرام:\n${rawText.slice(0, 120_000)}`,
    });

    const data = parseJsonSafe(interaction?.output_text || '{}', {
      booklets: [],
      verifiedQuestions: [],
      flaggedQuestions: [],
    });

    res.json({
      ok: true,
      booklets: data.booklets || [],
      verifiedQuestions: data.verifiedQuestions || [],
      flaggedQuestions: data.flaggedQuestions || [],
      modelUsed,
    });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 14. POST /api/general-ai
app.post('/api/general-ai', async (req: Request, res: Response) => {
  const { prompt, preferredModel, autoFallback } = req.body || {};
  if (!prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'النص مطلوب.' });
    return;
  }
  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: FAST_MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'minimal',
      tools: [{ type: 'google_search' }],
      input: prompt,
    });
    res.json({
      ok: true,
      text: (interaction?.output_text || '').trim(),
      citations: extractCitations(interaction),
      modelUsed,
    });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 15. POST /api/free-rafeeq/chat (حتى 8 ملفات / 65MB للملف + ذاكرة حية صامتة)
const PERSONA_PROMPTS: Record<string, string> = {
  default: 'أسلوبك رفيق سعودي ذكي رزين، قريب من القلب ومتزن في حكمه.',
  advisor: 'أسلوبك مستشار حياتي واجتماعي هادئ وعميق الرؤية، يزن الكفة ويقرأ العواقب برزانة.',
  writer: 'أسلوبك كاتب عربي بليغ وراقٍ، يصوغ الكلام بسلاسة وإحساس لغوي عالٍ خالٍ من التكلف.',
  analyst: 'أسلوبك محلل ذكي ودقيق يلتقط الجوهر والخيط المخفي بسرعة ووضوح.',
  humorist: 'أسلوبك خفيف الظل بذكاء وذوق راقٍ، يمزج الفكرة بذبات نظيفة غير مبتذلة.',
};

const ACTION_PROMPTS: Record<string, string> = {
  chat: 'رد بشكل طبيعي ومباشر وعميق على رسالة المستخدم.',
  organize_story: 'رتّب سالفة المستخدم وكلامه المبعثر بأسلوبه هو كأنه يسولف بطلاقة وجاذبية ومنطق متسلسل، دون قوائم أو إضافات مصطنعة.',
  gentleman_reply: 'اكتب رداً جنتلمان وبرستيج عالٍ يحفظ الهيبة واللباقة ويصل للقلب بأناقة وهدوء، جاهز للإرسال مباشرة.',
  bottom_line: 'أعطِ الزبدة الصافية والحاسمة مباشرة في فقرة أو فقرتين مركزتين بدون إطالة.',
  rewrite_like_me: 'أعد صياغة الرد السابق كأنه من كلام المستخدم نفسه بطبيعيته وعفويته.',
  rewrite_shorter: 'أعد صياغة الرد السابق بأسلوب أقصر وأكثر تكثيفاً دون فقد المعنى.',
  rewrite_classier: 'أعد صياغة الرد السابق بلغة أرقى وأفخم وأكثر برستيجاً.',
  rewrite_stronger: 'أعد صياغة الرد السابق بنبرة أقوى وأكثر حسماً وثباتاً.',
  rewrite_warmer: 'أعد صياغة الرد السابق بنبرة أدفأ وأقرب للقلب وألطف.',
  rewrite_witty: 'أعد صياغة الرد السابق بروح كوميدية ذكية وذبة خفيفة راقية.',
  memory_opinion: 'بناءً على الذاكرة الحية المرفقة عن شخصية المستخدم، أعطه رأياً صادقاً وذكياً ودافئاً عن شخصيته وطريقة تفكيره في فقرات بشرية متصلة.',
};

app.post('/api/free-rafeeq/chat', uploadFreeMulti.array('files', 8), async (req: Request, res: Response) => {
  const files = (req.files as Express.Multer.File[]) || [];
  const geminiCleanupNames: string[] = [];

  try {
    const message = String(req.body?.message || '').trim();
    const action = String(req.body?.action || 'chat');
    const persona = String(req.body?.persona || 'default');
    const targetText = String(req.body?.targetText || '').trim();
    const memory = String(req.body?.memory || '').trim();
    const preferredModel = req.body?.preferredModel;
    const autoFallback = req.body?.autoFallback !== 'false' && req.body?.autoFallback !== false;

    let skills: Record<string, boolean> = {
      human_story_gentleman: true,
      social_reading: true,
      light_wit: false,
    };
    if (req.body?.skills) {
      try {
        skills = { ...skills, ...JSON.parse(String(req.body.skills)) };
      } catch {
        // ignore
      }
    }

    let historyArr: Array<{ role: string; text: string }> = [];
    if (req.body?.history) {
      try {
        const parsed = JSON.parse(String(req.body.history));
        if (Array.isArray(parsed)) historyArr = parsed.slice(-14);
      } catch {
        // ignore
      }
    }

    if (!message && !targetText && files.length === 0 && action !== 'memory_opinion') {
      res.status(400).json({ error: 'اكتب رسالتك أو أرفق ملفاً أولاً.' });
      return;
    }

    const activeSkillInstructions: string[] = [];
    if (skills.human_story_gentleman) {
      activeSkillInstructions.push('مهارة الترتيب والصياغة البشرية: ركّز على الصياغة البشرية الراقية الخالية من أي قوالب آلية أو قوائم.');
    }
    if (skills.social_reading) {
      activeSkillInstructions.push('مهارة قراءة ما بين السطور: التقط النبرة النفسية والاجتماعية للموقف وتعامل معها بذكاء ولطف.');
    }
    if (skills.light_wit) {
      activeSkillInstructions.push('مهارة خفة الظل: اسمح بلمسة ذكاء وروح لطيفة موزونة دون ابتذال.');
    }

    const systemInstruction = [
      FREE_UNSLOP_CORE,
      PERSONA_PROMPTS[persona] || PERSONA_PROMPTS.default,
      ...activeSkillInstructions,
      ACTION_PROMPTS[action] || ACTION_PROMPTS.chat,
      memory ? `ما تعرفه عن المستخدم من ذاكرتك الحية (استفد منه بلطف دون إعلان ذلك):\n${memory.slice(0, 3000)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const inputParts: any[] = [];
    let hasMedia = false;

    for (const file of files) {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();
      if (ext === '.txt' || ext === '.md' || mime === 'text/plain' || mime === 'text/markdown') {
        inputParts.push({
          type: 'text',
          text: `محتوى ملف نصي (${file.originalname}):\n${fs.readFileSync(file.path, 'utf8').slice(0, 40_000)}`,
        });
      } else if (ext === '.json' || mime === 'application/json') {
        inputParts.push({
          type: 'text',
          text: `محتوى ملف JSON (${file.originalname}):\n${fs.readFileSync(file.path, 'utf8').slice(0, 40_000)}`,
        });
      } else {
        hasMedia = true;
        const stat = fs.statSync(file.path);
        const blockType = mime.startsWith('image/')
          ? 'image'
          : mime.startsWith('audio/')
            ? 'audio'
            : mime.startsWith('video/')
              ? 'video'
              : 'document';
        const actualMime = mime || (blockType === 'document' ? 'application/pdf' : 'application/octet-stream');
        if (stat.size <= 14 * 1024 * 1024) {
          inputParts.push({
            type: blockType,
            data: fs.readFileSync(file.path).toString('base64'),
            mime_type: actualMime,
          });
        } else {
          const uploaded = await uploadToGeminiAndWait(file.path, actualMime, file.originalname);
          geminiCleanupNames.push(uploaded.name);
          inputParts.push({
            type: blockType,
            uri: uploaded.uri,
            mime_type: uploaded.mimeType,
          });
        }
      }
    }

    const historyText = historyArr
      .map((m) => `${m.role === 'user' ? 'المستخدم' : 'رفيق'}: ${String(m.text || '').slice(0, 1200)}`)
      .join('\n\n');

    let textPrompt = '';
    if (historyText && !action.startsWith('rewrite_') && action !== 'memory_opinion') {
      textPrompt += `سياق الحوار الأخير:\n${historyText}\n\n`;
    }
    if (targetText) {
      textPrompt += `النص المطلوب إعادة صياغته:\n${targetText}\n\n`;
    }
    if (message) {
      textPrompt += message;
    } else if (action === 'memory_opinion') {
      textPrompt += 'عطني رأيك الصريح واللطيف بشخصيتي من خلال ما عرفته عني.';
    } else if (files.length > 0) {
      textPrompt += 'تأمل المرفقات وأعطني الخلاصة والرد المناسب.';
    }

    inputParts.push({ type: 'text', text: textPrompt });

    const temperature =
      action === 'organize_story' || action === 'bottom_line' ? 0.55 : 0.78;

    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: MODEL_CHAIN,
      preferredModel,
      autoFallback,
      useAudioClient: geminiCleanupNames.length > 0,
      hasMedia,
      temperature,
      systemInstruction,
      input: inputParts,
    });

    const reply = sanitizeFreeProse(interaction?.output_text || '');

    // Silent live memory update for chat / organize_story / gentleman_reply when message >= 20 chars
    let updatedMemory = memory;
    if (
      ['chat', 'organize_story', 'gentleman_reply'].includes(action) &&
      message.length >= 20
    ) {
      try {
        const memRes = await callGeminiChain({
          baseChain: FAST_MODEL_CHAIN,
          preferredModel: 'auto',
          autoFallback: true,
          temperature: 0.2,
          thinkingLevel: 'minimal',
          systemInstruction:
            'حدّث هذه الذاكرة الشخصية المختصرة عن المستخدم بصمت (أسلوبه، قيمه، اهتماماته، طريقته في الكلام) في فقرة واحدة موجزة جداً لا تتجاوز 140 كلمة بدون قوائم أو عناوين. إذا لم توجد معلومة شخصية جديدة تستحق الحفظ، أعد الذاكرة السابقة كما هي.',
          input: `الذاكرة السابقة:\n${memory || 'لا توجد ذاكرة بعد.'}\n\nرسالة المستخدم الجديدة:\n${message.slice(0, 2000)}`,
        });
        const candidate = (memRes.interaction?.output_text || '').trim();
        if (candidate && candidate.length > 10) {
          updatedMemory = candidate.slice(0, 1200);
        }
      } catch {
        // Silent failure: keep previous memory
      }
    }

    res.json({ ok: true, reply, updatedMemory, modelUsed });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  } finally {
    for (const gName of geminiCleanupNames) {
      await deleteGeminiFileSafe(gName);
    }
    for (const f of files) {
      safeUnlink(f.path);
    }
  }
});

// 16. POST /api/free-rafeeq/tts (audio/wav عبر gemini-3.8-flash-lite-tts, ar-SA, Charon)
app.post('/api/free-rafeeq/tts', async (req: Request, res: Response) => {
  const text = String(req.body?.text || '').trim().slice(0, 4000);
  if (!text) {
    res.status(400).json({ error: 'النص المطلوب تحويله إلى صوت فارغ.' });
    return;
  }

  try {
    const { audioAi } = getClients();
    const interaction: any = await withTimeout(
      (audioAi.interactions as any).create({
        model: TTS_MODEL,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Warm, calm, natural Arabic conversational voice',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'ar-SA',
              voice: 'Charon',
            },
          ],
        },
        store: false,
      }),
      60_000
    );

    const audio = interaction?.output_audio;
    if (!audio?.data) {
      throw new Error('لم يُرجع نموذج الصوت بيانات صوتية.');
    }

    res.json({
      ok: true,
      mimeType: audio.mime_type || 'audio/wav',
      data: audio.data,
      modelUsed: TTS_MODEL,
    });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// 17. POST /api/free-rafeeq/handoff (مذكرة تسليم بفقرات متصلة)
app.post('/api/free-rafeeq/handoff', async (req: Request, res: Response) => {
  const { history, memory, preferredModel, autoFallback } = req.body || {};
  const list = Array.isArray(history) ? history.slice(-30) : [];
  if (list.length === 0 && !memory) {
    res.status(400).json({ error: 'لا توجد محادثة بعد لإنشاء مذكرة تسليم.' });
    return;
  }

  const transcript = list
    .map((m: any) => `${m.role === 'user' ? 'المستخدم' : 'رفيق'}: ${String(m.text || '').slice(0, 1200)}`)
    .join('\n\n');

  try {
    const { interaction, modelUsed } = await callGeminiChain({
      baseChain: FAST_MODEL_CHAIN,
      preferredModel,
      autoFallback,
      thinkingLevel: 'minimal',
      temperature: 0.45,
      systemInstruction: `${FREE_UNSLOP_CORE}\nاكتب مذكرة تسليم جلسة مركزة وواضحة بفقرات بشرية متصلة جاهزة للنسخ لإكمال السياق في جلسة جديدة (أهم ما ناقشناه، ما تم التوصل إليه، نبرة المستخدم وتفضيلاته).`,
      input: `الذاكرة الحية:\n${memory || 'لا يوجد'}\n\nالمحادثة:\n${transcript}`,
    });

    res.json({
      ok: true,
      memo: sanitizeFreeProse(interaction?.output_text || ''),
      modelUsed,
    });
  } catch (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
  }
});

// معالجة أخطاء Multer وغيرها بأمان
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'حجم الملف يتجاوز الحد المسموح به على الخادم.' });
    return;
  }
  if (err) {
    res.status(500).json({ error: friendlyArabicError(err) });
    return;
  }
  next();
});

// خدمة Vite في التطوير وdist/ في الإنتاج
async function start() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Rafeeq server listening on http://${HOST}:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', scrubSecrets(err));
  process.exit(1);
});
