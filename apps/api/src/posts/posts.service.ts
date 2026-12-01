import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotifyService } from '../notify/notify.service';
import { WebhooksService } from '../notify/webhooks.service';
import { SearchService } from '../search/search.service';
import { ModerationService } from '../moderation/moderation.service';
import { AuthUser, ROLE_RANK } from '../common/auth.guard';
import { excerpt, extractMentions, hotScore, slugify } from '../common/text';

export const authorCard = { select: { id: true, username: true, name: true, avatarUrl: true, role: true } } as const;
const listInclude = { author: authorCard, category: true, tags: true } as const;

export type Sort = 'hot' | 'new' | 'top';

export interface CreatePostInput { title: string; contentMd: string; categoryId: string; tags?: string[]; tagIds?: string[] }

@Injectable()
export class PostsService {
  constructor(
    private prisma: PrismaService,
    private notify: NotifyService,
    private hooks: WebhooksService,
    private search: SearchService,
    private mod: ModerationService,
  ) {}

  async list(opts: { skip: number; take: number; tag?: string; category?: string; sort?: Sort; userId?: string }) {
    const where: Prisma.PostWhereInput = {
      hidden: false,
      ...(opts.tag ? { tags: { some: { slug: opts.tag } } } : {}),
      ...(opts.category ? { category: { slug: opts.category } } : {}),
    };
    const sort = opts.sort ?? 'hot';
    const total = await this.prisma.post.count({ where });

    let items;
    if (sort === 'hot') {
      // Rank a recent window in memory with the hot formula; good up to tens of thousands of posts.
      // At larger scale, persist `hot` as a column refreshed by a BullMQ job and ORDER BY it.
      const window = await this.prisma.post.findMany({ where, include: listInclude, orderBy: { createdAt: 'desc' }, take: 500 });
      items = window.sort((a, b) => hotScore(b.score, b.createdAt) - hotScore(a.score, a.createdAt)).slice(opts.skip, opts.skip + opts.take);
    } else {
      items = await this.prisma.post.findMany({
        where, include: listInclude, skip: opts.skip, take: opts.take,
        orderBy: sort === 'top' ? [{ score: 'desc' }, { createdAt: 'desc' }] : { createdAt: 'desc' },
      });
    }
    const decorated = await this.decorate(items, opts.userId);
    return { items: decorated.map((p) => ({ ...p, excerpt: excerpt(p.contentMd, 220) })), total, page: Math.floor(opts.skip / opts.take) + 1, pages: Math.max(1, Math.ceil(total / opts.take)) };
  }

  /** Adds `myVote` and `bookmarked` for the signed-in viewer. */
  private async decorate<T extends { id: string }>(posts: T[], userId?: string) {
    if (!userId || !posts.length) return posts.map((p) => ({ ...p, myVote: null, bookmarked: false }));
    const ids = posts.map((p) => p.id);
    const [votes, marks] = await Promise.all([
      this.prisma.vote.findMany({ where: { userId, postId: { in: ids } } }),
      this.prisma.bookmark.findMany({ where: { userId, postId: { in: ids } } }),
    ]);
    return posts.map((p) => ({
      ...p,
      myVote: votes.find((v) => v.postId === p.id)?.type ?? null,
      bookmarked: marks.some((m) => m.postId === p.id),
    }));
  }

  async get(id: string, viewer?: AuthUser) {
    const post = await this.prisma.post.findUnique({ where: { id }, include: listInclude });
    const isMod = viewer && ROLE_RANK[viewer.role] >= ROLE_RANK.MOD;
    if (!post || (post.hidden && !isMod && viewer?.sub !== post.authorId)) throw new NotFoundException('Post not found');
    const comments = await this.prisma.comment.findMany({
      where: { postId: id }, include: { author: authorCard }, orderBy: { createdAt: 'asc' },
    });
    const commentVotes = viewer
      ? await this.prisma.vote.findMany({ where: { userId: viewer.sub, commentId: { in: comments.map((c) => c.id) } } })
      : [];
    const [decorated] = await this.decorate([post], viewer?.sub);
    return {
      ...decorated,
      comments: comments.map((c) => ({
        ...c,
        // Hidden comments keep their place in the thread (so replies still make sense) but lose their content.
        contentMd: c.hidden && !isMod ? '' : c.contentMd,
        myVote: commentVotes.find((v) => v.commentId === c.id)?.type ?? null,
      })),
    };
  }

  private tagConnect(names: string[] = []) {
    const uniq = [...new Map(names.map((n) => n.trim()).filter(Boolean).map((n) => [slugify(n), n] as const)).entries()].slice(0, 5);
    return uniq.map(([slug, name]) => ({ where: { slug }, create: { slug, name: name.toLowerCase() } }));
  }

  async create(authorId: string, dto: CreatePostInput) {
    const category = await this.prisma.category.findFirst({ where: { OR: [{ id: dto.categoryId }, { slug: dto.categoryId }] } });
    if (!category) throw new NotFoundException('Category not found');
    const post = await this.prisma.post.create({
      data: {
        authorId, categoryId: category.id, title: dto.title.trim(), contentMd: dto.contentMd,
        tags: { connectOrCreate: this.tagConnect(dto.tags), ...(dto.tagIds?.length ? { connect: dto.tagIds.map((id) => ({ id })) } : {}) },
      },
      include: listInclude,
    });

    const mod = await this.mod.autoFlag({ postId: post.id }, `${post.title}\n${post.contentMd}`);
    await this.search.indexPost(post);
    await this.notify.onMention(extractMentions(post.contentMd), authorId, {
      title: `@${post.author.username} mentioned you in “${post.title}”`, body: excerpt(post.contentMd, 120), postId: post.id, actor: post.author.username,
    });
    this.hooks.dispatch('post.created', { id: post.id, title: post.title, author: post.author.username, category: category.slug, tags: post.tags.map((t) => t.name) });
    return { ...post, autoFlagged: mod.flagged };
  }

  private async assertCanEdit(id: string, user: AuthUser) {
    const post = await this.prisma.post.findUnique({ where: { id }, select: { authorId: true } });
    if (!post) throw new NotFoundException('Post not found');
    if (post.authorId !== user.sub && ROLE_RANK[user.role] < ROLE_RANK.MOD) throw new ForbiddenException('Not your post');
  }

  async update(id: string, user: AuthUser, dto: Partial<CreatePostInput>) {
    await this.assertCanEdit(id, user);
    const post = await this.prisma.post.update({
      where: { id },
      data: {
        ...(dto.title ? { title: dto.title.trim() } : {}),
        ...(dto.contentMd ? { contentMd: dto.contentMd } : {}),
        ...(dto.tags ? { tags: { set: [], connectOrCreate: this.tagConnect(dto.tags) } } : {}),
      },
      include: listInclude,
    });
    await this.search.indexPost(post);
    return post;
  }

  async remove(id: string, user: AuthUser) {
    await this.assertCanEdit(id, user);
    await this.prisma.post.delete({ where: { id } });
    await this.search.remove('posts', id);
    return { deleted: true };
  }

  async toggleBookmark(userId: string, postId: string) {
    const where = { userId_postId: { userId, postId } };
    const existing = await this.prisma.bookmark.findUnique({ where });
    if (existing) { await this.prisma.bookmark.delete({ where }); return { bookmarked: false }; }
    await this.prisma.bookmark.create({ data: { userId, postId } });
    return { bookmarked: true };
  }
}
