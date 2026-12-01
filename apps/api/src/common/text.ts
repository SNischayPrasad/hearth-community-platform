/** URL-safe slug: "Hello, World!" -> "hello-world" */
export function slugify(input: string): string {
  return input
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

/** Extract unique, lower-cased @usernames from markdown/plain text (ignores emails and code). */
export function extractMentions(text: string): string[] {
  const withoutCode = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const out = new Set<string>();
  for (const m of withoutCode.matchAll(/(^|[^\w@.])@([a-zA-Z0-9_]{2,32})\b/g)) out.add(m[2].toLowerCase());
  return [...out];
}

/** Plain-text excerpt from markdown, for notifications and search snippets. */
export function excerpt(md: string, len = 140): string {
  const plain = md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?[\s:|-]*-{3,}[\s:|-]*$/gm, ' ') // table separator rows
    .replace(/^\s*(?:[-+*]|\d+\.)\s+/gm, '') // list markers
    .replace(/[*_`~]+/g, '')
    .replace(/[#>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > len ? plain.slice(0, len - 1).trimEnd() + '…' : plain;
}

/**
 * "Hot" ranking (Reddit-style): log-scaled score plus a recency bonus,
 * so a fresh post with a few votes can outrank an older post with many.
 */
export function hotScore(score: number, createdAt: Date): number {
  const order = Math.log10(Math.max(Math.abs(score), 1));
  const sign = score > 0 ? 1 : score < 0 ? -1 : 0;
  const seconds = createdAt.getTime() / 1000 - 1_700_000_000;
  return Number((sign * order + seconds / 45_000).toFixed(7));
}
