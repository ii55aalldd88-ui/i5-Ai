import { useRef, useState } from 'react';
import { Upload, Loader2 } from 'lucide-react';
import type { AiPreferences, TelegramSortMode } from '../types';
import { extractHandout, extractMediaAndPurge, organizeTelegramContent } from '../lib/api';
import { isAudioOrVideoFile, parseTelegramJsonLocal } from '../lib/arabic';

export const TELEGRAM_ACCEPT = '.mp3,.m4a,.ogg,.wav,.json,.pdf,.txt,audio/mpeg,audio/mp4,audio/ogg,audio/wav,application/json,application/pdf,text/plain';

interface TelegramImportResult {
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
}

interface TelegramImportButtonProps {
  aiPrefs: AiPreferences;
  existingTopics: string[];
  bookletDigest: string;
  mode?: TelegramSortMode;
  sourceLabel?: string;
  variant?: 'primary' | 'soft';
  className?: string;
  label?: string;
  onImported: (result: TelegramImportResult) => void;
  onError: (message: string) => void;
  onProgress?: (status: string) => void;
}

export function TelegramImportButton({
  aiPrefs,
  existingTopics,
  bookletDigest,
  mode = 'auto',
  sourceLabel,
  variant = 'primary',
  className = '',
  label = 'إضافة ملف تيليجرام',
  onImported,
  onError,
  onProgress,
}: TelegramImportButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState('');

  async function processFiles(files: FileList | File[]) {
    const arr = Array.from(files);
    if (arr.length === 0) return;

    const allowedExt = /\.(mp3|m4a|ogg|wav|json|pdf|txt)$/i;
    const valid = arr.filter((f) => allowedExt.test(f.name) || f.type.startsWith('audio/') || f.type === 'application/pdf' || f.type === 'application/json' || f.type === 'text/plain');
    if (valid.length === 0) {
      onError('الصيغ المدعومة لملفات تيليجرام هي: MP3, M4A, OGG, WAV, JSON, PDF, TXT.');
      return;
    }

    setBusy(true);
    try {
      const combinedParts: string[] = [];
      for (let i = 0; i < valid.length; i++) {
        const file = valid[i];
        const stepMsg = `جاري استخراج (${i + 1}/${valid.length}): ${file.name}`;
        setStatusText(stepMsg);
        onProgress?.(stepMsg);

        const ext = file.name.toLowerCase();
        if (ext.endsWith('.json')) {
          const raw = await file.text();
          combinedParts.push(parseTelegramJsonLocal(raw));
        } else if (ext.endsWith('.txt')) {
          const raw = await file.text();
          combinedParts.push(raw.trim());
        } else if (isAudioOrVideoFile(file)) {
          const res = await extractMediaAndPurge(file, aiPrefs);
          if (res.text?.trim()) combinedParts.push(res.text.trim());
        } else {
          const res = await extractHandout(file, aiPrefs);
          if (res.text?.trim()) combinedParts.push(res.text.trim());
        }
      }

      const rawText = combinedParts.filter(Boolean).join('\n\n---\n\n').trim();
      if (!rawText) {
        throw new Error('لم يتم العثور على نص قابل للمعالجة داخل الملفات المرفقة.');
      }

      setStatusText('جاري الفرز والتدقيق الفقهي...');
      onProgress?.('جاري الفرز والتدقيق الفقهي...');

      const finalLabel = (sourceLabel || '').trim() || valid.map((f) => f.name.replace(/\.[^.]+$/, '')).join(' · ').slice(0, 60);
      const organized = await organizeTelegramContent(
        {
          rawText,
          sourceLabel: finalLabel,
          mode,
          existingTopics,
          bookletDigest,
        },
        aiPrefs
      );

      onImported({
        sourceLabel: finalLabel,
        booklets: organized.booklets || [],
        verifiedQuestions: organized.verifiedQuestions || [],
        flaggedQuestions: organized.flaggedQuestions || [],
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'تعذّر معالجة ملف تيليجرام.');
    } finally {
      setBusy(false);
      setStatusText('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={TELEGRAM_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void processFiles(e.target.files);
          }
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className={`${variant === 'primary' ? 'rafeeq-btn-primary' : 'rafeeq-btn-soft'} inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 min-h-[42px] ${className}`}
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            <span className="truncate max-w-[190px]">{statusText || 'جاري المعالجة...'}</span>
          </>
        ) : (
          <>
            <Upload className="h-4 w-4 shrink-0" />
            <span>{label}</span>
          </>
        )}
      </button>
    </>
  );
}
