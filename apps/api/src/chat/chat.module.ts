import { BadRequestException, Body, Controller, ForbiddenException, Get, Module, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { JwtGuard, RoleGuard, AuthUser } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';
import { slugify } from '../common/text';
import { authorCard } from '../posts/posts.service';

class ChannelDto {
  @IsString() @Matches(/^[a-z0-9-]{2,32}$/, { message: 'channel names are lowercase letters, numbers and dashes' }) name: string;
  @IsOptional() @IsString() @Length(0, 140) topic?: string;
}
class DmDto { @IsString() userId: string }

export const dmKey = (a: string, b: string) => [a, b].sort().join(':');

/**
 * REST side of chat: room directory, DM creation and paginated history.
 * Live delivery (send, typing, presence) happens on the Socket.IO gateway in apps/ws.
 */
@Controller('rooms')
@UseGuards(JwtGuard)
export class RoomsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() u: AuthUser) {
    const [channels, dms, memberships] = await Promise.all([
      this.prisma.room.findMany({ where: { kind: 'CHANNEL' }, orderBy: { createdAt: 'asc' }, include: { _count: { select: { members: true } } } }),
      this.prisma.room.findMany({
        where: { kind: 'DM', members: { some: { userId: u.sub } } },
        include: {
          members: { include: { user: authorCard } },
          messages: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      }),
      this.prisma.roomMember.findMany({ where: { userId: u.sub } }),
    ]);
    const lastRead = new Map(memberships.map((m) => [m.roomId, m.lastReadAt]));
    const unread = async (roomId: string) => {
      const since = lastRead.get(roomId);
      if (!since) return 0;
      return this.prisma.message.count({ where: { roomId, createdAt: { gt: since }, authorId: { not: u.sub } } });
    };
    return {
      channels: await Promise.all(channels.map(async ({ _count, ...c }) => ({ ...c, memberCount: _count.members, joined: lastRead.has(c.id), unread: await unread(c.id) }))),
      dms: (await Promise.all(dms.map(async (d) => ({
        id: d.id, kind: d.kind,
        other: d.members.find((m) => m.userId !== u.sub)?.user ?? d.members[0]?.user,
        lastMessage: d.messages[0] ?? null,
        unread: await unread(d.id),
      })))).sort((a, b) => +(b.lastMessage?.createdAt ?? 0) - +(a.lastMessage?.createdAt ?? 0)),
    };
  }

  @Post()
  @UseGuards(RoleGuard('MOD'))
  async createChannel(@Body() dto: ChannelDto) {
    const slug = slugify(dto.name);
    const room = await this.prisma.room.create({ data: { kind: 'CHANNEL', name: slug, slug, topic: dto.topic } });
    const users = await this.prisma.user.findMany({ select: { id: true } });
    await this.prisma.roomMember.createMany({ data: users.map((x) => ({ roomId: room.id, userId: x.id })), skipDuplicates: true });
    return room;
  }

  /** Find-or-create the 1:1 room between the caller and `userId`. */
  @Post('dm')
  async dm(@CurrentUser() u: AuthUser, @Body() dto: DmDto) {
    if (dto.userId === u.sub) throw new BadRequestException('You cannot DM yourself');
    const other = await this.prisma.user.findUnique({ where: { id: dto.userId }, select: { id: true } });
    if (!other) throw new NotFoundException('User not found');
    const key = dmKey(u.sub, dto.userId);
    return this.prisma.room.upsert({
      where: { dmKey: key },
      update: {},
      create: { kind: 'DM', dmKey: key, members: { create: [{ userId: u.sub }, { userId: dto.userId }] } },
      include: { members: { include: { user: authorCard } } },
    });
  }

  @Post(':id/join')
  async join(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const room = await this.prisma.room.findUnique({ where: { id } });
    if (!room || room.kind !== 'CHANNEL') throw new NotFoundException('Channel not found');
    return this.prisma.roomMember.upsert({ where: { roomId_userId: { roomId: id, userId: u.sub } }, update: {}, create: { roomId: id, userId: u.sub } });
  }

  @Post(':id/read')
  async read(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.prisma.roomMember.updateMany({ where: { roomId: id, userId: u.sub }, data: { lastReadAt: new Date() } });
    return { ok: true };
  }

  /** Cursor-paginated history, newest page first: GET /rooms/:id/messages?before=<messageId> */
  @Get(':id/messages')
  async messages(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('before') before?: string) {
    const room = await this.prisma.room.findUnique({ where: { id }, include: { members: { where: { userId: u.sub } } } });
    if (!room) throw new NotFoundException('Room not found');
    if (room.kind === 'DM' && !room.members.length) throw new ForbiddenException('Not a member of this conversation');
    const take = 50;
    const rows = await this.prisma.message.findMany({
      where: { roomId: id }, orderBy: { createdAt: 'desc' }, take: take + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      include: { author: authorCard },
    });
    return { items: rows.slice(0, take).reverse(), hasMore: rows.length > take };
  }
}

@Module({ controllers: [RoomsController] })
export class ChatModule {}
