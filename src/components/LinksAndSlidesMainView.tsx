import { useState } from 'react';
import { ChevronRight, ChevronLeft, Layers, Printer, AlertCircle } from 'lucide-react';
import type { Chapter } from '../types';

interface LinksAndSlidesMainViewProps {
  chapters: Chapter[];
  activeChapter: Chapter | null;
  onSelectChapter: (id: string) => void;
  onExportPdf: () => void;
}

type FilterKey = 'all' | 'maps' | 'subtleties' | 'diffs_codes' | 'slides';

export function LinksAndSlidesMainView({
  chapters,
  activeChapter,
  onSelectChapter,
  onExportPdf,
}: LinksAndSlidesMainViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [slideIdx, setSlideIdx] = useState(0);

  if (chapters.length === 0 || !activeChapter) {
    return (
      <div className="rafeeq-card p-10 text-center space-y-3 rf-animate-in">
        <Layers className="mx-auto h-10 w-10 text-[var(--rf-muted)] opacity-70" />
        <h1 className="font-heading text-xl font-bold">لا توجد خرائط أو شرائح بعد</h1>
        <p className="text-sm text-[var(--rf-muted)] max-w-md mx-auto">
          أضف باباً جديداً من صفحة الضبط والإعدادات لتظهر هنا الخرائط المتشعبة والصغائر والفروقات والشرائح التعليمية.
        </p>
      </div>
    );
  }

  const slides = activeChapter.slides || [];
  const safeSlideIdx = Math.min(slideIdx, Math.max(slides.length - 1, 0));
  const currentSlide = slides[safeSlideIdx];

  const showMaps = filter === 'all' || filter === 'maps';
  const showSubtleties = filter === 'all' || filter === 'subtleties';
  const showDiffsCodes = filter === 'all' || filter === 'diffs_codes';
  const showSlides = filter === 'all' || filter === 'slides';

  const filters: Array<{ id: FilterKey; label: string }> = [
    { id: 'all', label: 'الكل' },
    { id: 'maps', label: 'الخرائط' },
    { id: 'subtleties', label: 'الصغائر' },
    { id: 'diffs_codes', label: 'الفروقات والشفرات' },
    { id: 'slides', label: 'الشرائح' },
  ];

  return (
    <div className="space-y-5 rf-animate-in">
      {/* شريط التحكم والتصفية */}
      <div className="no-print rafeeq-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <select
            value={activeChapter.id}
            onChange={(e) => {
              onSelectChapter(e.target.value);
              setSlideIdx(0);
            }}
            aria-label="اختيار الباب"
            className="rafeeq-input rounded-xl px-3.5 py-2 text-sm font-bold min-h-[42px]"
          >
            {chapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onExportPdf}
            className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>تنزيل كملف PDF</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 min-h-[38px] ${
                filter === f.id ? 'rafeeq-btn-primary' : 'rafeeq-btn-soft'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. خرائط المفاهيم البصرية المتشعبة */}
      {showMaps && activeChapter.conceptMaps.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-heading text-xl font-extrabold">خرائط المفاهيم البصرية المتشعبة</h2>
          {activeChapter.conceptMaps.map((cm, mi) => (
            <div key={mi} className="rafeeq-card p-5 space-y-4">
              <h3 className="font-heading text-base font-bold text-[var(--rf-muted)]">{cm.title}</h3>
              {/* العقدة الجذرية + خط عمودي متصل بالفروع */}
              <div className="flex flex-col items-center">
                <div
                  className="rounded-2xl px-6 py-3 text-center font-heading text-base font-extrabold shadow-sm border"
                  style={{
                    backgroundColor: 'var(--rf-accent)',
                    color: 'var(--rf-accent-ink)',
                    borderColor: 'var(--rf-accent)',
                  }}
                >
                  {cm.rootLabel}
                </div>
                <div className="h-6 w-px" style={{ backgroundColor: 'var(--rf-accent-border)' }} />
                <div className="h-px w-2/3" style={{ backgroundColor: 'var(--rf-accent-border)' }} />
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {cm.branches.map((br, bi) => (
                  <div
                    key={bi}
                    className="rounded-2xl p-4 border space-y-2"
                    style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
                  >
                    <h4 className="font-heading text-sm font-bold text-[var(--rf-accent)]">{br.label}</h4>
                    <ul className="list-disc pr-4 text-sm space-y-1">
                      {br.items.map((it, ii) => (
                        <li key={ii}>{it}</li>
                      ))}
                    </ul>
                    {br.note && (
                      <p className="text-xs pt-1 border-t text-[var(--rf-muted)]" style={{ borderColor: 'var(--rf-border)' }}>
                        {br.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 2. الصغائر والدقائق والقيود اللفظية */}
      {showSubtleties && activeChapter.subtleties.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-heading text-xl font-extrabold">الصغائر والدقائق والقيود اللفظية</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {activeChapter.subtleties.map((s, si) => (
              <article key={si} className="rafeeq-card p-4 sm:p-5 space-y-2">
                <p className="text-xs font-bold text-[var(--rf-muted)]">{s.category}</p>
                <h3 className="font-heading text-base font-bold text-[var(--rf-accent)]">{s.title}</h3>
                <p className="text-sm leading-relaxed">{s.subtleDetail}</p>
                <div className="pt-2 border-t space-y-1 text-xs" style={{ borderColor: 'var(--rf-border)' }}>
                  <p>
                    <strong>سبب اختبار قياس لها: </strong>
                    {s.whyExamTestsIt}
                  </p>
                  <p className="text-[var(--rf-muted)]">
                    <strong className="text-[var(--rf-text)]">ما يظنه الطالب خطأً: </strong>
                    {s.contrastNote}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* 3. جداول الفروقات وشفرات الربط الذهني وتنبيهات الاختبار */}
      {showDiffsCodes &&
        (activeChapter.comparisons.length > 0 ||
          activeChapter.memoryCodes.length > 0 ||
          activeChapter.examAlerts.length > 0) && (
          <section className="space-y-4">
            <h2 className="font-heading text-xl font-extrabold">الفروقات وشفرات الحفظ وتنبيهات الاختبار</h2>

            {activeChapter.comparisons.length > 0 && (
              <div className="rafeeq-card p-4 sm:p-5 overflow-hidden">
                <h3 className="font-heading text-base font-bold mb-3">جدول الفروقات الحاسمة</h3>
                <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--rf-border)' }}>
                  <table className="w-full border-collapse text-sm tabular-nums">
                    <thead style={{ backgroundColor: 'var(--rf-table-head)' }}>
                      <tr>
                        <th className="p-3 text-right font-bold border-b" style={{ borderColor: 'var(--rf-border)' }}>المسألة</th>
                        <th className="p-3 text-right font-bold border-b" style={{ borderColor: 'var(--rf-border)' }}>الأول</th>
                        <th className="p-3 text-right font-bold border-b" style={{ borderColor: 'var(--rf-border)' }}>الثاني</th>
                        <th className="p-3 text-right font-bold border-b" style={{ borderColor: 'var(--rf-border)' }}>الفارق الحاسم</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeChapter.comparisons.map((row, ri) => (
                        <tr key={ri} className="border-b last:border-b-0" style={{ borderColor: 'var(--rf-border)' }}>
                          <td className="p-3 font-bold align-top">{row.issue}</td>
                          <td className="p-3 align-top">{row.itemA}</td>
                          <td className="p-3 align-top">{row.itemB}</td>
                          <td className="p-3 font-medium text-[var(--rf-accent)] align-top">{row.decisiveDifference}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeChapter.memoryCodes.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeChapter.memoryCodes.map((mc, ci) => (
                  <div key={ci} className="rafeeq-card p-4 space-y-1.5">
                    <h3 className="font-heading text-sm font-bold text-[var(--rf-muted)]">{mc.title}</h3>
                    <p className="font-heading text-lg font-extrabold text-[var(--rf-accent)]">{mc.codePhrase}</p>
                    <p className="text-sm leading-relaxed">{mc.howItWorks}</p>
                  </div>
                ))}
              </div>
            )}

            {activeChapter.examAlerts.length > 0 && (
              <div className="rafeeq-card p-5 space-y-2.5">
                <h3 className="font-heading text-base font-bold flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-[var(--rf-warning)]" />
                  <span>تنبيهات الاختبار المهمة</span>
                </h3>
                <ul className="space-y-2 text-sm">
                  {activeChapter.examAlerts.map((alert, ai) => (
                    <li
                      key={ai}
                      className="rounded-xl px-4 py-3 border leading-relaxed"
                      style={{
                        backgroundColor: 'var(--rf-warning-soft)',
                        borderColor: 'var(--rf-warning-border)',
                      }}
                    >
                      {alert}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

      {/* 4. الشرائح التعليمية (10–14 شريحة) */}
      {showSlides && slides.length > 0 && currentSlide && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-xl font-extrabold">الشرائح التعليمية السريعة</h2>
            <span className="text-xs font-bold tabular-nums text-[var(--rf-muted)]">
              شريحة {safeSlideIdx + 1} من {slides.length}
            </span>
          </div>

          <div className="rafeeq-card p-6 sm:p-8 space-y-5 min-h-[290px] flex flex-col justify-between">
            <div className="space-y-4">
              <p className="text-xs font-bold text-[var(--rf-muted)] tabular-nums">
                {currentSlide.number}. {currentSlide.kicker}
              </p>
              <h3 className="font-heading text-2xl font-extrabold text-[var(--rf-accent)]">
                {currentSlide.title}
              </h3>
              <ul className="list-disc pr-6 space-y-2 text-base leading-relaxed">
                {currentSlide.bullets.slice(0, 4).map((b, bi) => (
                  <li key={bi}>{b}</li>
                ))}
              </ul>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 pt-4 border-t" style={{ borderColor: 'var(--rf-border)' }}>
              <div
                className="rounded-xl p-3.5 border text-sm"
                style={{ backgroundColor: 'var(--rf-accent-soft)', borderColor: 'var(--rf-accent-border)' }}
              >
                <p className="text-xs font-bold text-[var(--rf-accent)] mb-0.5">الزبدة الحاسمة</p>
                <p className="font-medium">{currentSlide.keyTakeaway}</p>
              </div>
              <div
                className="rounded-xl p-3.5 border text-sm"
                style={{ backgroundColor: 'var(--rf-surface)', borderColor: 'var(--rf-border)' }}
              >
                <p className="text-xs font-bold text-[var(--rf-muted)] mb-0.5">مفتاح التذكّر</p>
                <p className="font-medium">{currentSlide.memoryHook}</p>
              </div>
            </div>
          </div>

          <div className="no-print flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={safeSlideIdx === 0}
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              className="rafeeq-btn-soft inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold min-h-[42px]"
            >
              <ChevronRight className="h-4 w-4" />
              <span>السابقة</span>
            </button>
            <div className="hidden sm:flex items-center gap-1 overflow-x-auto max-w-[60%]">
              {slides.map((sl, i) => (
                <button
                  key={sl.number}
                  type="button"
                  onClick={() => setSlideIdx(i)}
                  className="h-7 min-w-[28px] rounded-lg px-2 text-xs font-bold tabular-nums transition-colors"
                  style={{
                    backgroundColor: i === safeSlideIdx ? 'var(--rf-accent)' : 'var(--rf-surface)',
                    color: i === safeSlideIdx ? 'var(--rf-accent-ink)' : 'var(--rf-muted)',
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={safeSlideIdx >= slides.length - 1}
              onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
              className="rafeeq-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold min-h-[42px]"
            >
              <span>التالية</span>
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
