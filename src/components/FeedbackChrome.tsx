import { CheckCircle2, AlertCircle, X, WifiOff, RotateCcw, Loader2 } from 'lucide-react';
import { STAGE_LABELS, STAGE_ORDER, type Chapter, type StageKey, type ToastItem } from '../types';

export function OfflineIndicator({ isOffline }: { isOffline: boolean }) {
  if (!isOffline) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold shadow-lg border"
      style={{
        backgroundColor: 'var(--rf-warning-soft)',
        borderColor: 'var(--rf-warning-border)',
        color: 'var(--rf-warning)',
        backdropFilter: 'blur(10px)',
      }}
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span className="whitespace-nowrap">أنت غير متصل بالإنترنت — تصفّح الملزمة المحفوظة متاح</span>
    </div>
  );
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="no-print fixed top-16 left-1/2 z-[70] flex w-[min(92vw,460px)] -translate-x-1/2 flex-col gap-2 pointer-events-none"
    >
      {toasts.map((t) => {
        const isSuccess = t.kind === 'success';
        return (
          <div
            key={t.id}
            className="rf-animate-in pointer-events-auto flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium shadow-lg border"
            style={{
              backgroundColor: 'var(--rf-card)',
              borderColor: isSuccess ? 'var(--rf-success-border)' : 'var(--rf-danger-border)',
              color: 'var(--rf-text)',
            }}
          >
            {isSuccess ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--rf-success)' }} />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--rf-danger)' }} />
            )}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="إغلاق الإشعار"
              className="rounded-lg p-1 text-[var(--rf-muted)] hover:bg-[var(--rf-surface)] hover:text-[var(--rf-text)] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function PreparationProgressBanner({
  chapter,
  onRetry,
}: {
  chapter: Chapter;
  onRetry: (chapterId: string, fromStage: StageKey) => void;
}) {
  const doneCount = STAGE_ORDER.filter((k) => chapter.stageStatus[k] === 'done').length;
  const runningKey = STAGE_ORDER.find((k) => chapter.stageStatus[k] === 'running');
  const errorKey = STAGE_ORDER.find((k) => chapter.stageStatus[k] === 'error');
  const allDone = doneCount === STAGE_ORDER.length;

  if (allDone && !errorKey && !runningKey) return null;

  const progressPct = Math.round((doneCount / STAGE_ORDER.length) * 100);

  return (
    <div className="no-print rafeeq-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {runningKey ? (
            <Loader2 className="h-4 w-4 animate-spin text-[var(--rf-accent)] shrink-0" />
          ) : errorKey ? (
            <AlertCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--rf-danger)' }} />
          ) : (
            <Loader2 className="h-4 w-4 text-[var(--rf-muted)] shrink-0" />
          )}
          <span className="font-heading text-sm font-bold">
            {runningKey
              ? `جاري إعداد: ${STAGE_LABELS[runningKey]}`
              : errorKey
                ? `توقف الإعداد عند: ${STAGE_LABELS[errorKey]}`
                : 'بانتظار استكمال إعداد الباب'}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold tabular-nums text-[var(--rf-muted)]">
            {doneCount} / {STAGE_ORDER.length} مكتمل
          </span>
          {errorKey && (
            <button
              type="button"
              onClick={() => onRetry(chapter.id, errorKey)}
              className="rafeeq-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          )}
        </div>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--rf-surface)]">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${progressPct}%`,
            backgroundColor: errorKey ? 'var(--rf-danger)' : 'var(--rf-accent)',
          }}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {STAGE_ORDER.map((stageKey, idx) => {
          const st = chapter.stageStatus[stageKey];
          return (
            <div
              key={stageKey}
              className="flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs border"
              style={{
                backgroundColor:
                  st === 'done'
                    ? 'var(--rf-accent-soft)'
                    : st === 'error'
                      ? 'var(--rf-danger-soft)'
                      : 'var(--rf-surface)',
                borderColor:
                  st === 'running'
                    ? 'var(--rf-accent)'
                    : st === 'error'
                      ? 'var(--rf-danger-border)'
                      : 'var(--rf-border)',
                color:
                  st === 'done'
                    ? 'var(--rf-accent)'
                    : st === 'error'
                      ? 'var(--rf-danger)'
                      : 'var(--rf-muted)',
              }}
            >
              <span className="tabular-nums font-bold">{idx + 1}.</span>
              <span className="truncate font-medium">{STAGE_LABELS[stageKey]}</span>
            </div>
          );
        })}
      </div>

      {errorKey && chapter.stageError?.[errorKey] && (
        <p className="text-xs leading-relaxed" style={{ color: 'var(--rf-danger)' }}>
          {chapter.stageError[errorKey]}
        </p>
      )}
    </div>
  );
}
