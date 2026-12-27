import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface ArabicMarkdownProps {
  content: string;
  className?: string;
}

export function ArabicMarkdown({ content, className = '' }: ArabicMarkdownProps) {
  if (!content?.trim()) return null;

  return (
    <div className={`arabic-prose ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ children }) => (
            <div className="rf-table-wrap">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) => {
            const safeHref = href && /^https?:\/\//i.test(href) ? href : undefined;
            if (!safeHref) return <span>{children}</span>;
            return (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--rf-accent-border)] underline-offset-4 text-[var(--rf-accent)] hover:opacity-80"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
