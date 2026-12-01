import { Body, Controller, Get, Module, NotFoundException, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, IsUrl, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { JwtGuard, AuthUser } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';
import { publicUser } from '../auth/auth.module';

class UpdateMeDto {
  @IsOptional() @IsString() @Length(1, 60) name?: string;
  @IsOptional() @IsString() @Length(0, 280) bio?: string;
  @IsOptional() @IsUrl({ require_tld: false }) avatarUrl?: string;
  @IsOptional() @IsBoolean() digestOptIn?: boolean;
}

const card = { id: true, username: true, name: true, avatarUrl: true, role: true } as const;

@Controller('users')
export class UsersController {
  constructor(private prisma: PrismaService) {}

  /** Directory / mention autocomplete: GET /users?q=ali */
  @Get()
  list(@Query('q') q = '') {
    return this.prisma.user.findMany({
      where: { bannedAt: null, ...(q ? { OR: [{ username: { contains: q, mode: 'insensitive' } }, { name: { contains: q, mode: 'insensitive' } }] } : {}) },
      select: card, orderBy: { username: 'asc' }, take: 20,
    });
  }

  @Get('me/bookmarks')
  @UseGuards(JwtGuard)
  async bookmarks(@CurrentUser() u: AuthUser) {
    const rows = await this.prisma.bookmark.findMany({
      where: { userId: u.sub, post: { hidden: false } }, orderBy: { createdAt: 'desc' },
      include: { post: { include: { author: { select: card }, category: true, tags: true } } },
    });
    return rows.map((r) => ({ ...r.post, bookmarked: true }));
  }

  @Patch('me')
  @UseGuards(JwtGuard)
  async update(@CurrentUser() u: AuthUser, @Body() dto: UpdateMeDto) {
    return publicUser(await this.prisma.user.update({ where: { id: u.sub }, data: dto }));
  }

  /** Public profile with stats and recent activity. */
  @Get(':username')
  async profile(@Param('username') username: string) {
    const user = await this.prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
      select: { ...card, bio: true, createdAt: true, bannedAt: true, _count: { select: { posts: true, comments: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    const [posts, karma] = await Promise.all([
      this.prisma.post.findMany({
        where: { authorId: user.id, hidden: false }, orderBy: { createdAt: 'desc' }, take: 20,
        include: { category: true, tags: true, author: { select: card } },
      }),
      this.prisma.post.aggregate({ where: { authorId: user.id }, _sum: { score: true } }),
    ]);
    return { ...user, karma: karma._sum.score ?? 0, posts };
  }
}

@Module({ controllers: [UsersController] })
export class UsersModule {}
