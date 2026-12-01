import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { MeiliSearch } from 'meilisearch';
import { PrismaService } from '../prisma/prisma.service';
import { excerpt } from '../common/text';

/** Highlight markers. The UI splits on these instead of rendering HTML, so user content can never inject markup. */
export const HL_PRE = '\u0001';
export const HL_POST = '\u0002';

export interface SearchHit {
  id: string;
  kind: 'post' | 'comment';
  postId: string;
  title: string;
  snippet: string;
  category?: { name: string; slug: string; color: string } | null;
  tags?: string[];
  author: string;
  score: number;
  commentCount?: number;
  createdAt: string;
}

export interface SearchResult { engine: 'meilisearch' | 'postgres'; query: string; hits: SearchHit[]; total: number; tookMs: number }

type PostForIndex = {
  id: string; title: string; contentMd: string; score: number; commentCount: number; createdAt: Date; hidden: boolean;
  author: { username: string }; category: { name: string; slug: string; color: string }; tags: { name: string; slug: string }[];
};

/**
 * Meilisearch-backed search with a transparent Postgres fallback.
 * When MEILI_HOST is unset or unreachable, queries run as case-insensitive `ILIKE` scans,
 * so the feature keeps working in minimal environments.
 */
@Injectable()
export class SearchService implements OnModuleInit {
  private readonly log = new Logger('Search');
  private client: MeiliSearch | null = null;

  constructor(private prisma: PrismaService) {}

  get engine(): 'meilisearch' | 'postgres' { return this.client ? 'meilisearch' : 'postgres'; }

  async onModuleInit() {
    const host = process.env.MEILI_HOST;
    if (!host) { this.log.log('MEILI_HOST not set — using Postgres search fallback'); return; }
    try {
      const client = new MeiliSearch({ host, apiKey: process.env.MEILI_KEY || undefined });
      await client.health();
      await client.createIndex('posts', { primaryKey: 'id' }).catch(() => undefined);
      await client.createIndex('comments', { primaryKey: 'id' }).catch(() => undefined);
      await client.index('posts').updateSettings({
        searchableAttributes: ['title', 'tags', 'content', 'author'],
        filterableAttributes: ['categorySlug', 'tags', 'hidden'],
        sortableAttributes: ['createdAt', 'score'],
      });
      await client.index('comments').updateSettings({
        searchableAttributes: ['content', 'author', 'postTitle'],
        filterableAttributes: ['hidden'],
        sortableAttributes: ['createdAt'],
      });
      this.client = client;
      this.log.log(`Meilisearch connected at ${host}`);
    } catch (e) {
      this.log.warn(`Meilisearch unreachable (${(e as Error).message}) — using Postgres fallback`);
    }
  }

  // ---------- indexing ----------
  private postDoc(p: PostForIndex) {
    return {
      id: p.id, title: p.title, content: p.contentMd, author: p.author.username,
      categorySlug: p.category.slug, category: p.category, tags: p.tags.map((t) => t.name),
      score: p.score, commentCount: p.commentCount, hidden: p.hidden, createdAt: p.createdAt.getTime(),
    };
  }

  async indexPost(p: PostForIndex) {
    if (!this.client) return;
    await this.client.index('posts').addDocuments([this.postDoc(p)]).catch((e) => this.log.warn(e.message));
  }

  async indexComment(c: { id: string; postId: string; contentMd: string; createdAt: Date; hidden: boolean; author: { username: string }; post: { title: string } }) {
    if (!this.client) return;
    await this.client.index('comments').addDocuments([{
      id: c.id, postId: c.postId, content: c.contentMd, author: c.author.username, postTitle: c.post.title,
      hidden: c.hidden, createdAt: c.createdAt.getTime(),
    }]).catch((e) => this.log.warn(e.message));
  }

  async remove(kind: 'posts' | 'comments', id: string) {
    if (!this.client) return;
    await this.client.index(kind).deleteDocument(id).catch(() => undefined);
  }

  /** Rebuild both indexes from Postgres (admin action / after restoring a backup). */
  async reindexAll() {
    if (!this.client) return { engine: this.engine, posts: 0, comments: 0 };
    const posts = await this.prisma.post.findMany({ where: { hidden: false }, include: { author: true, category: true, tags: true } });
    const comments = await this.prisma.comment.findMany({ where: { hidden: false }, include: { author: true, post: { select: { title: true } } } });
    await this.client.index('posts').deleteAllDocuments();
    await this.client.index('comments').deleteAllDocuments();
    await this.client.index('posts').addDocuments(posts.map((p) => this.postDoc(p)));
    await this.client.index('comments').addDocuments(comments.map((c) => ({
      id: c.id, postId: c.postId, content: c.contentMd, author: c.author.username, postTitle: c.post.title, hidden: false, createdAt: c.createdAt.getTime(),
    })));
    return { engine: this.engine, posts: posts.length, comments: comments.length };
  }

  // ---------- querying ----------
  async searchPosts(q: string, opts: { category?: string; tag?: string; limit?: number } = {}): Promise<SearchResult> {
    const started = Date.now();
    const limit = Math.min(opts.limit ?? 25, 50);
    if (this.client) {
      const filter = ['hidden = false'];
      if (opts.category) filter.push(`categorySlug = "${opts.category.replace(/"/g, '')}"`);
      if (opts.tag) filter.push(`tags = "${opts.tag.replace(/"/g, '')}"`);
      const r = await this.client.index('posts').search(q, {
        limit, filter, attributesToHighlight: ['title', 'content'], attributesToCrop: ['content'], cropLength: 28,
        highlightPreTag: HL_PRE, highlightPostTag: HL_POST,
      });
      return {
        engine: 'meilisearch', query: q, total: r.estimatedTotalHits ?? r.hits.length, tookMs: r.processingTimeMs,
        hits: r.hits.map((h: any) => ({
          id: h.id, kind: 'post', postId: h.id, title: h._formatted?.title ?? h.title, snippet: h._formatted?.content ?? excerpt(h.content),
          category: h.category, tags: h.tags, author: h.author, score: h.score, commentCount: h.commentCount, createdAt: new Date(h.createdAt).toISOString(),
        })),
      };
    }
    const posts = await this.prisma.post.findMany({
      where: {
        hidden: false,
        OR: [{ title: { contains: q, mode: 'insensitive' } }, { contentMd: { contains: q, mode: 'insensitive' } }, { tags: { some: { name: { contains: q, mode: 'insensitive' } } } }],
        ...(opts.category ? { category: { slug: opts.category } } : {}),
        ...(opts.tag ? { tags: { some: { slug: opts.tag } } } : {}),
      },
      include: { author: { select: { username: true } }, category: true, tags: true },
      orderBy: [{ score: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    return {
      engine: 'postgres', query: q, total: posts.length, tookMs: Date.now() - started,
      hits: posts.map((p) => ({
        id: p.id, kind: 'post', postId: p.id, title: highlight(p.title, q), snippet: highlight(snippetAround(p.contentMd, q), q),
        category: { name: p.category.name, slug: p.category.slug, color: p.category.color }, tags: p.tags.map((t) => t.name),
        author: p.author.username, score: p.score, commentCount: p.commentCount, createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  async searchComments(q: string, limit = 15): Promise<SearchResult> {
    const started = Date.now();
    if (this.client) {
      const r = await this.client.index('comments').search(q, {
        limit, filter: ['hidden = false'], attributesToHighlight: ['content'], attributesToCrop: ['content'], cropLength: 28,
        highlightPreTag: HL_PRE, highlightPostTag: HL_POST,
      });
      return {
        engine: 'meilisearch', query: q, total: r.estimatedTotalHits ?? r.hits.length, tookMs: r.processingTimeMs,
        hits: r.hits.map((h: any) => ({ id: h.id, kind: 'comment', postId: h.postId, title: h.postTitle, snippet: h._formatted?.content ?? h.content, author: h.author, score: 0, createdAt: new Date(h.createdAt).toISOString() })),
      };
    }
    const comments = await this.prisma.comment.findMany({
      where: { hidden: false, contentMd: { contains: q, mode: 'insensitive' } },
      include: { author: { select: { username: true } }, post: { select: { title: true } } },
      orderBy: { createdAt: 'desc' }, take: limit,
    });
    return {
      engine: 'postgres', query: q, total: comments.length, tookMs: Date.now() - started,
      hits: comments.map((c) => ({ id: c.id, kind: 'comment', postId: c.postId, title: c.post.title, snippet: highlight(snippetAround(c.contentMd, q), q), author: c.author.username, score: c.score, createdAt: c.createdAt.toISOString() })),
    };
  }
}

function snippetAround(md: string, q: string, radius = 90): string {
  const plain = excerpt(md, 100_000);
  const i = plain.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return excerpt(md, radius * 2);
  const start = Math.max(0, i - radius);
  return (start > 0 ? '…' : '') + plain.slice(start, i + q.length + radius) + (i + q.length + radius < plain.length ? '…' : '');
}

function highlight(text: string, q: string): string {
  if (!q.trim()) return text;
  const esc = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(esc, 'gi'), (m) => `${HL_PRE}${m}${HL_POST}`);
}
