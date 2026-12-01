import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { loadEnv } from './common/env';
import { CommonModule } from './common/common.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CategoriesModule } from './categories/categories.module';
import { PostsModule } from './posts/posts.module';
import { CommentsModule } from './comments/comments.module';
import { SearchModule } from './search/search.module';
import { NotifyModule } from './notify/notify.module';
import { ModerationModule } from './moderation/moderation.module';
import { FilesModule } from './files/files.module';
import { ChatModule } from './chat/chat.module';
import { JobsModule } from './jobs/jobs.module';
import { HealthModule } from './health/health.module';

loadEnv();

@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET ?? 'change-me',
      signOptions: { expiresIn: process.env.JWT_EXPIRES_IN ?? '7d' },
    }),
    PrismaModule,
    CommonModule,
    NotifyModule,
    SearchModule,
    ModerationModule,
    AuthModule,
    UsersModule,
    CategoriesModule,
    PostsModule,
    CommentsModule,
    FilesModule,
    ChatModule,
    JobsModule,
    HealthModule,
  ],
})
export class AppModule {}
