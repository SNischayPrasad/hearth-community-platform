import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { JwtGuard, OptionalJwtGuard, AuthUser } from '../common/auth.guard';
import { CurrentUser } from '../common/common.module';
import { PostsService, Sort } from './posts.service';
import { VotesService } from './votes.service';

export class ListPostsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) take = 20;
  @IsOptional() @IsString() tag?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsIn(['hot', 'new', 'top']) sort?: Sort;
}

export class CreatePostDto {
  @IsString() @Length(4, 160) title: string;
  @IsString() @Length(1, 40_000) contentMd: string;
  @IsString() categoryId: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) tags?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) tagIds?: string[];
}

export class UpdatePostDto {
  @IsOptional() @IsString() @Length(4, 160) title?: string;
  @IsOptional() @IsString() @Length(1, 40_000) contentMd?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsString({ each: true }) tags?: string[];
}

export class VoteDto { @IsIn(['UP', 'DOWN']) type: 'UP' | 'DOWN' }

@Controller('posts')
export class PostsController {
  constructor(private postsSvc: PostsService, private votes: VotesService) {}

  /** GET /posts?page=1&tag=nextjs&category=help&sort=hot|new|top */
  @Get()
  @UseGuards(OptionalJwtGuard)
  list(@Query() q: ListPostsQuery, @CurrentUser() u?: AuthUser) {
    const take = q.take ?? 20;
    return this.postsSvc.list({ skip: (q.page - 1) * take, take, tag: q.tag, category: q.category, sort: q.sort, userId: u?.sub });
  }

  @Get(':id')
  @UseGuards(OptionalJwtGuard)
  get(@Param('id') id: string, @CurrentUser() u?: AuthUser) { return this.postsSvc.get(id, u); }

  @Post()
  @UseGuards(JwtGuard)
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePostDto) { return this.postsSvc.create(u.sub, dto); }

  @Patch(':id')
  @UseGuards(JwtGuard)
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdatePostDto) { return this.postsSvc.update(id, u, dto); }

  @Delete(':id')
  @UseGuards(JwtGuard)
  remove(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.postsSvc.remove(id, u); }

  @Post(':id/vote')
  @UseGuards(JwtGuard)
  vote(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: VoteDto) {
    return this.votes.vote(u.sub, { postId: id }, dto.type);
  }

  @Post(':id/bookmark')
  @UseGuards(JwtGuard)
  bookmark(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.postsSvc.toggleBookmark(u.sub, id); }
}

@Module({ providers: [PostsService, VotesService], controllers: [PostsController], exports: [PostsService, VotesService] })
export class PostsModule {}
