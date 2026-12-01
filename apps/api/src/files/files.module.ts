import { BadRequestException, Controller, Get, Injectable, Logger, Module, NotFoundException, Param, Post, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomBytes } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { JwtGuard, AuthUser } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED = /^(image\/(png|jpe?g|gif|webp|avif)|application\/pdf|text\/plain|application\/zip)$/;
// SVG is deliberately excluded: it can carry script.

/**
 * Storage abstraction. `local` writes to ./uploads (served statically);
 * `s3` writes to any S3-compatible bucket (AWS S3, MinIO, R2) and serves files via short-lived signed URLs.
 */
@Injectable()
export class StorageService {
  private readonly log = new Logger('Storage');
  readonly driver = (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3';
  private s3?: S3Client;
  private bucket = process.env.S3_BUCKET ?? 'hearth';

  constructor() {
    if (this.driver === 's3') {
      this.s3 = new S3Client({
        region: process.env.S3_REGION ?? 'us-east-1',
        endpoint: process.env.S3_ENDPOINT,
        forcePathStyle: !!process.env.S3_ENDPOINT, // MinIO
        credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? '', secretAccessKey: process.env.S3_SECRET_KEY ?? '' },
      });
      this.log.log(`S3 storage → bucket "${this.bucket}"`);
    }
  }

  async put(key: string, body: Buffer, mime: string) {
    if (this.s3) {
      await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: mime }));
      return;
    }
    const path = join(process.cwd(), 'uploads', key);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, body);
  }

  /** Signed GET URL, valid for 1 hour. */
  signedUrl(key: string) {
    if (!this.s3) return Promise.resolve(`/uploads/${key}`);
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: 3600 });
  }
}

@Controller('files')
export class FilesController {
  constructor(private prisma: PrismaService, private storage: StorageService) {}

  /** multipart/form-data with a single `file` field. Returns a URL usable in markdown or chat messages. */
  @Post()
  @UseGuards(JwtGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async upload(@CurrentUser() u: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file uploaded (field name must be "file")');
    if (!ALLOWED.test(file.mimetype)) throw new BadRequestException(`Unsupported file type ${file.mimetype}`);
    const ext = extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8);
    const month = new Date().toISOString().slice(0, 7);
    const key = `${month}/${randomBytes(12).toString('hex')}${ext}`;
    await this.storage.put(key, file.buffer, file.mimetype);
    const id = randomBytes(10).toString('hex');
    const url = this.storage.driver === 's3' ? `/api/files/${id}/raw` : `/uploads/${key}`;
    const upload = await this.prisma.upload.create({ data: { id, ownerId: u.sub, key, url, mime: file.mimetype, size: file.size } });
    return { id: upload.id, url: upload.url, mime: upload.mime, size: upload.size, name: file.originalname, isImage: file.mimetype.startsWith('image/') };
  }

  /** Redirects to a fresh signed URL (S3) or the static path (local). */
  @Get(':id/raw')
  async raw(@Param('id') id: string, @Res() res: Response) {
    const f = await this.prisma.upload.findUnique({ where: { id } });
    if (!f) throw new NotFoundException('File not found');
    res.redirect(302, await this.storage.signedUrl(f.key));
  }

  @Get(':id/signed')
  async signed(@Param('id') id: string) {
    const f = await this.prisma.upload.findUnique({ where: { id } });
    if (!f) throw new NotFoundException('File not found');
    return { url: await this.storage.signedUrl(f.key), expiresIn: this.storage.driver === 's3' ? 3600 : null };
  }
}

@Module({ providers: [StorageService], controllers: [FilesController], exports: [StorageService] })
export class FilesModule {}
