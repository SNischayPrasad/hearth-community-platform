import { Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Module, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { JwtGuard, AuthUser } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';

export class RegisterDto {
  @IsEmail() email: string;
  @IsString() @Matches(/^[a-zA-Z0-9_]{3,24}$/, { message: 'username must be 3–24 letters, numbers or underscores' }) username: string;
  @IsString() @Length(8, 128) password: string;
  @IsOptional() @IsString() @Length(1, 60) name?: string;
}

export class LoginDto {
  @IsString() email: string; // email or username
  @IsString() @Length(1, 128) password: string;
}

export function publicUser(u: User) {
  return { id: u.id, email: u.email, username: u.username, name: u.name, avatarUrl: u.avatarUrl, bio: u.bio, role: u.role, createdAt: u.createdAt };
}

const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  sign(u: Pick<User, 'id' | 'role' | 'username'>) {
    return this.jwt.sign({ sub: u.id, role: u.role, username: u.username });
  }

  async register(dto: RegisterDto) {
    const email = dto.email.toLowerCase().trim();
    const clash = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { username: { equals: dto.username, mode: 'insensitive' } }] },
      select: { email: true },
    });
    if (clash) throw new ConflictException(clash.email === email ? 'Email already registered' : 'Username taken');
    const user = await this.prisma.user.create({
      data: {
        email, username: dto.username, name: dto.name ?? dto.username,
        password: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      },
    });
    // Auto-join public channels so the chat is never empty for newcomers.
    const channels = await this.prisma.room.findMany({ where: { kind: 'CHANNEL' }, select: { id: true } });
    if (channels.length) await this.prisma.roomMember.createMany({ data: channels.map((c) => ({ roomId: c.id, userId: user.id })), skipDuplicates: true });
    return { token: this.sign(user), user: publicUser(user) };
  }

  /** Constant-ish time: always runs bcrypt even when the user doesn't exist. */
  async validate(identifier: string, password: string) {
    const id = identifier.toLowerCase().trim();
    const user = await this.prisma.user.findFirst({ where: { OR: [{ email: id }, { username: { equals: id, mode: 'insensitive' } }] } });
    const ok = await bcrypt.compare(password, user?.password ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv');
    if (!user || !ok) throw new UnauthorizedException('Invalid credentials');
    if (user.bannedAt) throw new ForbiddenException(`Account suspended${user.banReason ? `: ${user.banReason}` : ''}`);
    return user;
  }
}

@Controller('auth')
export class AuthController {
  constructor(private authSvc: AuthService, private prisma: PrismaService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) { return this.authSvc.register(dto); }

  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto) {
    const user = await this.authSvc.validate(dto.email, dto.password);
    return { token: this.authSvc.sign(user), user: publicUser(user) };
  }

  /** Token rotation: exchange a still-valid token for a fresh one (re-reads role from DB). */
  @Post('refresh')
  @HttpCode(200)
  @UseGuards(JwtGuard)
  async refresh(@CurrentUser() u: AuthUser) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: u.sub } });
    return { token: this.authSvc.sign(user), user: publicUser(user) };
  }

  @Get('me')
  @UseGuards(JwtGuard)
  async me(@CurrentUser() u: AuthUser) {
    return publicUser(await this.prisma.user.findUniqueOrThrow({ where: { id: u.sub } }));
  }
}

@Module({ providers: [AuthService], controllers: [AuthController], exports: [AuthService] })
export class AuthModule {}
