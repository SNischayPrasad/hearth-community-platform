import { Injectable, NotFoundException } from '@nestjs/common';
import { VoteType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const value = (t: VoteType | null | undefined) => (t === 'UP' ? 1 : t === 'DOWN' ? -1 : 0);

/**
 * Vote semantics (same for posts and comments):
 *   - first vote        -> recorded
 *   - same vote again   -> removed (toggle off)
 *   - opposite vote     -> switched
 * The denormalised `score` column is adjusted by the delta inside one transaction.
 */
@Injectable()
export class VotesService {
  constructor(private prisma: PrismaService) {}

  async vote(userId: string, target: { postId: string } | { commentId: string }, type: VoteType) {
    return this.prisma.$transaction(async (tx) => {
      const isPost = 'postId' in target;
      const id = isPost ? target.postId : target.commentId;
      const exists = isPost
        ? await tx.post.findUnique({ where: { id }, select: { id: true } })
        : await tx.comment.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw new NotFoundException(isPost ? 'Post not found' : 'Comment not found');

      const where = isPost ? { userId_postId: { userId, postId: id } } : { userId_commentId: { userId, commentId: id } };
      const existing = await tx.vote.findUnique({ where });
      let next: VoteType | null;
      if (!existing) { await tx.vote.create({ data: { userId, type, ...target } }); next = type; }
      else if (existing.type === type) { await tx.vote.delete({ where: { id: existing.id } }); next = null; }
      else { await tx.vote.update({ where: { id: existing.id }, data: { type } }); next = type; }

      const delta = value(next) - value(existing?.type);
      const updated = isPost
        ? await tx.post.update({ where: { id }, data: { score: { increment: delta } }, select: { score: true } })
        : await tx.comment.update({ where: { id }, data: { score: { increment: delta } }, select: { score: true } });
      return { score: updated.score, myVote: next };
    });
  }
}
