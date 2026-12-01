import { BadRequestException, Controller, Get, Global, Module, Post, Query, UseGuards } from '@nestjs/common';
import { RoleGuard } from '../common/auth.guard';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private search: SearchService) {}

  /** GET /search/posts?q=socket&category=help&tag=nextjs */
  @Get('posts')
  posts(@Query('q') q = '', @Query('category') category?: string, @Query('tag') tag?: string) {
    if (q.length > 200) throw new BadRequestException('Query too long');
    return this.search.searchPosts(q.trim(), { category, tag });
  }

  @Get('comments')
  comments(@Query('q') q = '') {
    if (q.length > 200) throw new BadRequestException('Query too long');
    return this.search.searchComments(q.trim());
  }

  /** Combined endpoint used by the search page. */
  @Get()
  async all(@Query('q') q = '') {
    if (q.length > 200) throw new BadRequestException('Query too long');
    const [posts, comments] = await Promise.all([this.search.searchPosts(q.trim()), this.search.searchComments(q.trim())]);
    return { engine: posts.engine, query: q, posts: posts.hits, comments: comments.hits, tookMs: posts.tookMs + comments.tookMs };
  }

  @Post('reindex')
  @UseGuards(RoleGuard('ADMIN'))
  reindex() { return this.search.reindexAll(); }
}

@Global()
@Module({ providers: [SearchService], controllers: [SearchController], exports: [SearchService] })
export class SearchModule {}
