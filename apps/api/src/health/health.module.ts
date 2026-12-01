import { Controller, Get, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { StorageService, FilesModule } from '../files/files.module';
import { JobsModule, JobsService } from '../jobs/jobs.module';

@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService, private search: SearchService, private storage: StorageService, private jobs: JobsService) {}

  /** Liveness + which optional backends are active. */
  @Get()
  async health() {
    let db = 'up';
    try { await this.prisma.$queryRaw`SELECT 1`; } catch { db = 'down'; }
    const [users, posts, messages] = db === 'up'
      ? await Promise.all([this.prisma.user.count(), this.prisma.post.count(), this.prisma.message.count()])
      : [0, 0, 0];
    return {
      status: db === 'up' ? 'ok' : 'degraded',
      uptimeSec: Math.round(process.uptime()),
      services: { db, search: this.search.engine, jobs: this.jobs.mode, storage: this.storage.driver },
      counts: { users, posts, messages },
    };
  }
}

@Module({ imports: [FilesModule, JobsModule], controllers: [HealthController] })
export class HealthModule {}
