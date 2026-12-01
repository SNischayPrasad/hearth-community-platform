import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { FlagStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { NotifyService } from '../notify/notify.service';
import { WebhooksService } from '../notify/webhooks.service';
import { RealtimeClient } from '../notify/realtime.client';
import { scoreToxicity } from '../common/toxicity';
import { excerpt } from '../common/text';
import { ROLE_RANK } from '../common/auth.guard';

type Target = { postId?: string; commentId?: string };

@Injectable()
export class ModerationService {
  private readonly log = new Logger('Moderation');
  readonly threshold = Number(process.env.TOXICITY_THRESHOLD ?? 0.6);

  constructor(
    private prisma: PrismaService,
    private search: SearchService,
    private notify: NotifyService,
    private hooks: WebhooksService,
    private realtime: RealtimeClient,
  ) {}

  /** A member reports a post or comment. Duplicate pending reports by the same user are collapsed. */
  async flag(reporterId: string, dto: Target & { reason: string }) {
    if (!!dto.postId === !!dto.commentId) throw new BadRequestException('Provide exactly one of postId or commentId');
    if (dto.postId && !(await this.prisma.post.findUnique({ where: { id: dto.postId }, select: { id: true } }))) throw new NotFoundException('Post not found');
    if (dto.commentId && !(await this.prisma.comment.findUnique({ where: { id: dto.commentId }, select: { id: true } }))) throw new NotFoundException('Comment not found');

    const existing = await this.prisma.flag.findFirst({
      where: { reporterId, status: 'PENDING', targetPostId: dto.postId ?? null, targetCommentId: dto.commentId ?? null },
    });
    if (existing) return existing;

    const flag = await this.prisma.flag.create({
      data: { reporterId, reason: dto.reason.slice(0, 500), targetPostId: dto.postId, targetCommentId: dto.commentId },
    });
    this.hooks.dispatch('flag.created', { id: flag.id, ...dto, auto: false });
    return flag;
  }

  /** Called on every new post/comment: score the text and auto-flag it when above threshold. */
  async autoFlag(target: Target, text: string) {
    const result = scoreToxicity(text);
    if (result.score < this.threshold) return { flagged: false, ...result };
    const flag = await this.prisma.flag.create({
      data: {
        reporterId: null, toxicity: result.score,
        reason: `auto: toxicity ${result.score.toFixed(2)} (${result.reasons.join(', ')})`,
        targetPostId: target.postId, targetCommentId: target.commentId,
      },
    });
    this.log.log(`auto-flagged ${target.postId ? 'post ' + target.postId : 'comment ' + target.commentId} @ ${result.score}`);
    this.hooks.dispatch('flag.created', { id: flag.id, ...target, auto: true, score: result.score });
    return { flagged: true, flagId: flag.id, ...result };
  }

  queue(status: FlagStatus = 'PENDING') {
    return this.prisma.flag.findMany({
      where: { status },
      orderBy: [{ toxicity: { sort: 'desc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 100,
      include: {
        reporter: { select: { id: true, username: true } },
        resolver: { select: { id: true, username: true } },
        targetPost: { select: { id: true, title: true, contentMd: true, hidden: true, createdAt: true, author: { select: { id: true, username: true, bannedAt: true } } } },
        targetComment: { select: { id: true, contentMd: true, postId: true, hidden: true, createdAt: true, author: { select: { id: true, username: true, bannedAt: true } } } },
      },
    });
  }

  /**
   * APPROVED = the report is upheld: content is hidden, removed from search, author notified.
   * REJECTED = dismissed: content stays (and is restored if it had been hidden).
   * Every other pending flag on the same target is resolved together.
   */
  async resolve(flagId: string, status: 'APPROVED' | 'REJECTED', resolverId: string) {
    const flag = await this.prisma.flag.findUnique({ where: { id: flagId } });
    if (!flag) throw new NotFoundException('Flag not found');
    const hidden = status === 'APPROVED';
    const now = new Date();

    await this.prisma.flag.updateMany({
      where: { status: 'PENDING', targetPostId: flag.targetPostId, targetCommentId: flag.targetCommentId },
      data: { status, resolverId, resolvedAt: now },
    });
    await this.prisma.flag.update({ where: { id: flagId }, data: { status, resolverId, resolvedAt: now } });

    if (flag.targetPostId) {
      const post = await this.prisma.post.update({ where: { id: flag.targetPostId }, data: { hidden }, include: { author: true, category: true, tags: true } });
      if (hidden) {
        await this.search.remove('posts', post.id);
        await this.notify.create(post.authorId, 'system', { title: 'Your post was removed by a moderator', body: `“${post.title}” violated the community guidelines.`, postId: post.id });
      } else await this.search.indexPost(post);
    } else if (flag.targetCommentId) {
      const c = await this.prisma.comment.update({ where: { id: flag.targetCommentId }, data: { hidden }, include: { author: true, post: { select: { title: true } } } });
      if (hidden) {
        await this.search.remove('comments', c.id);
        await this.notify.create(c.authorId, 'system', { title: 'Your comment was removed by a moderator', body: excerpt(c.contentMd, 80), postId: c.postId });
      } else await this.search.indexComment(c);
    }
    return this.prisma.flag.findUnique({ where: { id: flagId } });
  }

  async ban(actor: { sub: string; role: Role }, userId: string, reason: string) {
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new NotFoundException('User not found');
    if (target.id === actor.sub) throw new BadRequestException('You cannot ban yourself');
    if (ROLE_RANK[target.role] >= ROLE_RANK[actor.role]) throw new ForbiddenException('You can only ban users below your role');
    const user = await this.prisma.user.update({ where: { id: userId }, data: { bannedAt: new Date(), banReason: reason.slice(0, 300) } });
    await this.realtime.emit({ type: 'kick', userId, reason }); // disconnect live sockets
    return { id: user.id, username: user.username, bannedAt: user.bannedAt };
  }

  async unban(userId: string) {
    const user = await this.prisma.user.update({ where: { id: userId }, data: { bannedAt: null, banReason: null } });
    return { id: user.id, username: user.username, bannedAt: null };
  }

  async stats() {
    const since = new Date(Date.now() - 24 * 3600_000);
    const [pending, auto, resolved24h, banned] = await Promise.all([
      this.prisma.flag.count({ where: { status: 'PENDING' } }),
      this.prisma.flag.count({ where: { status: 'PENDING', reporterId: null } }),
      this.prisma.flag.count({ where: { resolvedAt: { gte: since } } }),
      this.prisma.user.count({ where: { bannedAt: { not: null } } }),
    ]);
    return { pending, auto, resolved24h, banned, threshold: this.threshold };
  }
}
