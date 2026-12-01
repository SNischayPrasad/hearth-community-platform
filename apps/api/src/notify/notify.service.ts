import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeClient } from './realtime.client';

export type NotificationKind = 'mention' | 'reply' | 'dm' | 'system' | 'digest';

@Injectable()
export class NotifyService {
  constructor(private prisma: PrismaService, private realtime: RealtimeClient) {}

  /** Persist a notification and push it live on the user's private `notify:<userId>` channel. */
  async create(userId: string, kind: NotificationKind, payload: Prisma.InputJsonObject) {
    const notification = await this.prisma.notification.create({ data: { userId, kind, payload } });
    await this.realtime.emit({ type: 'notify', userId, notification });
    return notification;
  }

  /** Notify every @mentioned user (except the author). Usernames are matched case-insensitively. */
  async onMention(usernames: string[], actorId: string, payload: Prisma.InputJsonObject) {
    if (!usernames.length) return [];
    const users = await this.prisma.user.findMany({
      where: { username: { in: usernames, mode: 'insensitive' }, id: { not: actorId }, bannedAt: null },
      select: { id: true },
    });
    return Promise.all(users.map((u) => this.create(u.id, 'mention', payload)));
  }

  async onReply(recipientId: string, actorId: string, payload: Prisma.InputJsonObject) {
    if (recipientId === actorId) return null;
    return this.create(recipientId, 'reply', payload);
  }

  async list(userId: string, take = 30, cursor?: string) {
    const items = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = items.length > take;
    return { items: items.slice(0, take), nextCursor: hasMore ? items[take - 1].id : null };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, seen: false } });
  }

  async markSeen(userId: string, ids?: string[]) {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, seen: false, ...(ids?.length ? { id: { in: ids } } : {}) },
      data: { seen: true },
    });
    return { updated: count };
  }
}
