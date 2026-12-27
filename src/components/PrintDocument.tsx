import { ArabicMarkdown } from './ArabicMarkdown';
import type {
  AskMeMessage,
  Chapter,
  PrintSelection,
  QuizQuestion,
  TelegramBooklet,
} from '../types';

interface PrintDocumentProps {
  selection: PrintSelection;
  chapters: Chapter[];
  activeChapter: Chapter | null;
  telegramBooklets: TelegramBooklet[];
  tajmiat: QuizQuestion[];
  askMessages: AskMeMessage[];
}

export function PrintDocument({
  selection,
  chapters,
  activeChapter,
  telegramBooklets,
  tajmiat,
  askMessages,
}: PrintDocumentProps) {
  const targetChapters = activeChapter ? [activeChapter] : chapters;

  return (
    <div className="print-only print-root" dir="rtl">
      <div className="mb-8 border-b pb-4" style={{ borderColor: '#d5cfc2' }}>
        <h1 className="font-heading text-3xl font-extrabold" style={{ color: '#3d5220' }}>
          رفيق — الملزمة الذكية الموحدة
        </h1>
        <p className="mt-1 text-sm" style={{ color: '#5a534a' }}>
          نسخة مُصدَّرة بصيغة PDF عربية عالية الدقة
          {activeChapter ? ` · الباب: ${activeChapter.title}` : ''}
        </p>
      </div>

      {/* 1. قسم تيليجرام */}
      {selection.telegram && (
        <section className="space-y-6">
          <h2 className="font-heading text-2xl font-bold border-b pb-2" style={{ color: '#3d5220' }}>
            أولاً: ملف تيليجرام والتجميعات المنظّمة
          </h2>

          {telegramBooklets.length > 0 && (
            <div className="space-y-5">
              {telegramBooklets.map((b) => (
                <article key={b.id} className="print-avoid-break rounded-xl border p-4 space-y-2">
                  <h3 className="font-heading text-lg font-bold">{b.topic}</h3>
                  {b.summary && <p className="text-sm leading-relaxed">{b.summary}</p>}
                  {b.keyPoints.length > 0 && (
                    <ul className="list-disc pr-5 text-sm space-y-1">
                      {b.keyPoints.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  )}
                  {b.markdown && <ArabicMarkdown content={b.markdown} className="text-sm" />}
                </article>
              ))}
            </div>
          )}

          {tajmiat.length > 0 && (
            <div className="space-y-3">
              <h3 className="font-heading text-xl font-bold">بنك أسئلة التجميعات الموثّقة</h3>
              {tajmiat.map((q, idx) => (
                <div key={q.id} className="print-avoid-break rounded-xl border p-3.5 text-sm space-y-1.5">
                  <p className="font-bold">
                    {idx + 1}. {q.question}
                  </p>
                  <ul className="pr-4 space-y-0.5">
                    {q.options.map((opt, oi) => (
                      <li key={oi}>
                        {oi === q.correctIndex ? '✓ ' : '• '}
                        {opt}
                      </li>
                    ))}
                  </ul>
                  {q.explanation && (
                    <p className="text-xs pt-1 border-t" style={{ color: '#453e35' }}>
                      التعليل: {q.explanation} {q.quickRule ? `| القاعدة: ${q.quickRule}` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. قسم الشرح والاستنباطات */}
      {selection.explanation && targetChapters.length > 0 && (
        <section className={`space-y-6 ${selection.telegram ? 'print-page-break' : ''}`}>
          <h2 className="font-heading text-2xl font-bold border-b pb-2" style={{ color: '#3d5220' }}>
            ثانياً: الشرح العلمي الصافي والاستنباطات الذكية
          </h2>
          {targetChapters.map((ch) => (
            <div key={ch.id} className="space-y-4">
              <h3 className="font-heading text-xl font-bold">{ch.title}</h3>
              {ch.definitions.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {ch.definitions.map((d, i) => (
                    <div key={i} className="print-avoid-break rounded-xl border p-3 text-sm">
                      <p className="font-bold">{d.term}</p>
                      <p>{d.definition}</p>
                      {d.constraint && <p className="text-xs mt-1">القيد: {d.constraint}</p>}
                    </div>
                  ))}
                </div>
              )}
              {ch.explanationMarkdown && <ArabicMarkdown content={ch.explanationMarkdown} />}
              {ch.deductions.length > 0 && (
                <div className="space-y-3 pt-2">
                  <h4 className="font-heading text-lg font-bold">الاستنباطات الذكية العميقة</h4>
                  {ch.deductions.map((d, i) => (
                    <div key={d.id || i} className="print-avoid-break rounded-xl border p-3.5 text-sm space-y-1">
                      <p className="font-bold">{i + 1}. {d.title}</p>
                      <p>أصل القاعدتين: {d.ruleOrigin}</p>
                      <p>الاستنباط الخفي: {d.compoundDeduction}</p>
                      <p>فخ قياس: {d.qiyasTrap}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* 3. قسم الربط والشرائح */}
      {selection.linksSlides && targetChapters.length > 0 && (
        <section className="print-page-break space-y-6">
          <h2 className="font-heading text-2xl font-bold border-b pb-2" style={{ color: '#3d5220' }}>
            ثالثاً: الربط الذهني والصغائر والشرائح التعليمية
          </h2>
          {targetChapters.map((ch) => (
            <div key={ch.id} className="space-y-5">
              <h3 className="font-heading text-xl font-bold">{ch.title}</h3>
              {ch.subtleties.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-heading text-lg font-bold">الصغائر والدقائق والقيود اللفظية</h4>
                  {ch.subtleties.map((s, i) => (
                    <div key={i} className="print-avoid-break rounded-xl border p-3 text-sm">
                      <p className="font-bold">{s.title} ({s.category})</p>
                      <p>{s.subtleDetail}</p>
                      <p className="text-xs mt-1">لماذا يختبر قياس فيها: {s.whyExamTestsIt} — الخطأ الشائع: {s.contrastNote}</p>
                    </div>
                  ))}
                </div>
              )}
              {ch.comparisons.length > 0 && (
                <div className="print-avoid-break">
                  <h4 className="font-heading text-lg font-bold mb-2">جدول الفروقات الحاسمة</h4>
                  <table className="w-full border-collapse text-sm tabular-nums">
                    <thead>
                      <tr style={{ backgroundColor: '#ece8df' }}>
                        <th className="border p-2 text-right">المسألة</th>
                        <th className="border p-2 text-right">الأول</th>
                        <th className="border p-2 text-right">الثاني</th>
                        <th className="border p-2 text-right">الفارق الحاسم</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ch.comparisons.map((c, i) => (
                        <tr key={i}>
                          <td className="border p-2 font-bold">{c.issue}</td>
                          <td className="border p-2">{c.itemA}</td>
                          <td className="border p-2">{c.itemB}</td>
                          <td className="border p-2">{c.decisiveDifference}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {ch.memoryCodes.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {ch.memoryCodes.map((m, i) => (
                    <div key={i} className="print-avoid-break rounded-xl border p-3 text-sm">
                      <p className="font-bold">{m.title}: {m.codePhrase}</p>
                      <p>{m.howItWorks}</p>
                    </div>
                  ))}
                </div>
              )}
              {ch.examAlerts.length > 0 && (
                <ul className="list-disc pr-5 text-sm space-y-1">
                  {ch.examAlerts.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              )}
              {ch.slides.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  {ch.slides.map((sl) => (
                    <div key={sl.number} className="print-avoid-break rounded-xl border p-3 text-sm space-y-1">
                      <p className="text-xs font-bold">شريحة {sl.number} · {sl.kicker}</p>
                      <p className="font-heading font-bold">{sl.title}</p>
                      <ul className="list-disc pr-4 text-xs space-y-0.5">
                        {sl.bullets.map((b, bi) => (
                          <li key={bi}>{b}</li>
                        ))}
                      </ul>
                      <p className="text-xs font-bold pt-1">الزبدة: {sl.keyTakeaway}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* 4. قسم اسألني */}
      {selection.askMe && askMessages.length > 0 && (
        <section className="print-page-break space-y-4">
          <h2 className="font-heading text-2xl font-bold border-b pb-2" style={{ color: '#3d5220' }}>
            رابعاً: سجل التوضيحات والإثراء (اسألني)
          </h2>
          {askMessages.map((m) => (
            <div key={m.id} className="print-avoid-break rounded-xl border p-3.5 text-sm">
              <p className="font-bold mb-1">
                {m.role === 'user'
                  ? 'السؤال:'
                  : m.sourceBadge === 'chapter'
                    ? 'إجابة رفيق (من الملزمة):'
                    : 'إجابة رفيق (من المصادر المعتمدة):'}
              </p>
              <ArabicMarkdown content={m.text} className="text-sm" />
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
