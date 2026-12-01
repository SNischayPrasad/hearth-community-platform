import { Body, Controller, Get, Module, Post, UseGuards } from '@nestjs/common';
import { IsHexColor, IsOptional, IsString, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { RoleGuard } from '../common/auth.guard';
import { slugify } from '../common/text';

class CategoryDto {
  @IsString() @Length(2, 40) name: string;
  @IsOptional() @IsString() @Length(0, 200) desc?: string;
  @IsOptional() @IsHexColor() color?: string;
}

@Controller('categories')
export class CategoriesController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list() {
    const cats = await this.prisma.category.findMany({
      orderBy: { position: 'asc' },
      include: { _count: { select: { posts: { where: { hidden: false } } } } },
    });
    return cats.map(({ _count, ...c }) => ({ ...c, postCount: _count.posts }));
  }

  @Post()
  @UseGuards(RoleGuard('ADMIN'))
  async create(@Body() dto: CategoryDto) {
    const position = await this.prisma.category.count();
    return this.prisma.category.create({ data: { name: dto.name, slug: slugify(dto.name), desc: dto.desc, color: dto.color ?? '#f59e0b', position } });
  }
}

@Controller('tags')
export class TagsController {
  constructor(private prisma: PrismaService) {}

  /** Tags ordered by popularity (visible post count). */
  @Get()
  async list() {
    const tags = await this.prisma.tag.findMany({ include: { _count: { select: { posts: { where: { hidden: false } } } } } });
    return tags.map(({ _count, ...t }) => ({ ...t, postCount: _count.posts })).sort((a, b) => b.postCount - a.postCount);
  }
}

@Module({ controllers: [CategoriesController, TagsController] })
export class CategoriesModule {}
