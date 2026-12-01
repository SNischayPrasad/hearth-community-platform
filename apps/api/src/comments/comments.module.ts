import { BadRequestException, Body, Controller, Delete, ForbiddenException, Injectable, Module, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { NotifyService } from '../notify/notify.service';
import { WebhooksService } from '../notify/webhooks.service';
import { SearchService } from '../search/search.service';
import { ModerationService } from '../moderation/moderation.service';
import { JwtGuard, AuthUser, ROLE_RANK } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';
import { excerpt, extractMentions } from '../common/text';
import { PostsModule, VoteDto } from '../posts/posts.module';
import { VotesService } from '../posts/votes.service';
import { authorCard } from '../posts/posts.service';

class CreateCommentDto {
  @IsString() postId: string;
  @IsString() @Length(1, 10_000) contentMd: string;
  @IsOptional() @IsString() parentId?: string; // threaded replies
}

const MAX_DEPTH = 6;

@Injectable()
export class CommentsService {
  constructor(
    private prisma: PrismaService,
    private notify: NotifyService,
    private hooks: WebhooksService,
    private search: SearchService,
    private mod: ModerationService,
  ) {}

  private async depth(parentId: string) {
    let d = 1; let cur: string | null = parentId;
    while (cur && d <= MAX_DEPTH) {
      const c: { parentId: string | null } | null = await this.prisma.comment.findUnique({ where: { id: cur }, select: { parentId: true } });
      cur = c?.parentId ?? null; d++;
    }
    return d;
  }

  async add(authorId: string, dto: CreateCommentDto) {
    const post = await this.prisma.post.findUnique({ where: { id: dto.postId }, select: { id: true, title: true, authorId: true, hidden: true } });
    if (!post || post.hidden) throw new NotFoundException('Post not found');

    let parentAuthorId: string | null = null;
    if (dto.parentId) {
      const parent = await this.prisma.comment.findUnique({ where: { id: dto.parentId }, select: { postId: true, authorId: true } });
      if (!parent || parent.postId !== dto.postId) throw new BadRequestException('Parent comment does not belong to this post');
      if ((await this.depth(dto.parentId)) > MAX_DEPTH) throw new BadRequestException(`Threads are limited to ${MAX_DEPTH} levels`);
      parentAuthorId = parent.authorId;
    }

    const [comment] = await this.prisma.$transaction([
      this.prisma.comment.create({
        data: { postId: dto.postId, authorId, contentMd: dto.contentMd, parentId: dto.parentId },
        include: { author: authorCard, post: { select: { title: true } } },
      }),
      this.prisma.post.update({ where: { id: dto.postId }, data: { commentCount: { increment: 1 } } }),
    ]);

    const actor = comment.author.username;
    const base = { postId: post.id, commentId: comment.id, actor, body: excerpt(comment.contentMd, 120) };
    // Reply notification goes to the parent comment's author, or the post author for top-level comments.
    await this.notify.onReply(parentAuthorId ?? post.authorId, authorId, {
      ...base, title: parentAuthorId ? `@${actor} replied to your comment` : `@${actor} commented on “${post.title}”`,
    });
    await this.notify.onMention(extractMentions(comment.contentMd), authorId, { ...base, title: `@${actor} mentioned you on “${post.title}”` });
    await this.mod.autoFlag({ commentId: comment.id }, comment.contentMd);
    await this.search.indexComment(comment);
    this.hooks.dispatch('comment.created', { id: comment.id, postId: post.id, author: actor, parentId: dto.parentId ?? null });

    const { post: _p, ...rest } = comment;
    return { ...rest, myVote: null };
  }

  async remove(id: string, user: AuthUser) {
    const c = await this.prisma.comment.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Comment not found');
    if (c.authorId !== user.sub && ROLE_RANK[user.role] < ROLE_RANK.MOD) throw new ForbiddenException('Not your comment');
    // Soft-delete so replies keep their context.
    await this.prisma.comment.update({ where: { id }, data: { hidden: true, contentMd: '' } });
    await this.search.remove('comments', id);
    return { deleted: true };
  }
}

@Controller('comments')
export class CommentsController {
  constructor(private commentsSvc: CommentsService, private votes: VotesService) {}

  @Post()
  @UseGuards(JwtGuard)
  comment(@CurrentUser() u: AuthUser, @Body() dto: CreateCommentDto) { return this.commentsSvc.add(u.sub, dto); }

  @Post(':id/vote')
  @UseGuards(JwtGuard)
  vote(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: VoteDto) {
    return this.votes.vote(u.sub, { commentId: id }, dto.type);
  }

  @Delete(':id')
  @UseGuards(JwtGuard)
  remove(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.commentsSvc.remove(id, u); }
}

@Module({ imports: [PostsModule], providers: [CommentsService], controllers: [CommentsController] })
export class CommentsModule {}
