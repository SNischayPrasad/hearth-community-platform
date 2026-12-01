'use client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Turns @username into a profile link (outside code spans/blocks). */
function linkMentions(md: string) {
  return md
    .split(/(```[\s\S]*?```|`[^`]*`)/g)
    .map((part) => (part.startsWith('`') ? part : part.replace(/(^|[^\w@./])@([a-zA-Z0-9_]{2,32})\b/g, '$1[@$2](/u/$2)')))
    .join('');
}

/** Safe markdown: react-markdown never renders raw HTML, so user content can't inject markup. */
export function Markdown({ children, className = '' }: { children: string; className?: string }) {
  return (
    <div className={`prose-hearth ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children: c }) => {
            const isMention = href?.startsWith('/u/');
            const external = href?.startsWith('http');
            return <a href={href} className={isMention ? 'mention' : undefined} {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>{c}</a>;
          },
        }}
      >
        {linkMentions(children)}
      </ReactMarkdown>
    </div>
  );
}
