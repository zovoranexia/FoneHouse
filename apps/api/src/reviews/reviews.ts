import { Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { LOCALES, REVIEW_STATUSES } from '@fonehaus/shared';
import { AuditService } from '../audit/audit.service';
import { Ctx, CurrentUser, Permissions, Public, RateLimit } from '../common/decorators';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import type { Principal, RequestContext } from '../common/types';
import { paginated } from '../common/utils';
import { PrismaService } from '../prisma/prisma.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export class CreateReviewDto {
  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  body?: string;

  @ApiPropertyOptional({ enum: LOCALES })
  @IsOptional()
  @IsIn(LOCALES as readonly string[])
  locale?: string;
}

export class ModerateReviewDto {
  @ApiProperty({ enum: REVIEW_STATUSES })
  @IsIn(REVIEW_STATUSES as readonly string[])
  status!: ReviewStatus;
}

export class AdminReviewListQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: REVIEW_STATUSES, description: 'PENDING = the moderation queue' })
  @IsOptional()
  @IsIn(REVIEW_STATUSES as readonly string[])
  status?: ReviewStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  productId?: string;
}

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async visibleProduct(slug: string) {
    const product = await this.prisma.product.findFirst({ where: { slug, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async list(slug: string, page: number, limit: number) {
    const { id } = await this.visibleProduct(slug);
    const where: Prisma.ReviewWhereInput = { productId: id, status: 'APPROVED' };
    const [rows, total, grouped] = await Promise.all([
      this.prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, include: { user: { select: { firstName: true, lastName: true } } } }),
      this.prisma.review.count({ where }),
      this.prisma.review.groupBy({ by: ['rating'], where, _count: { _all: true } }),
    ]);
    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    for (const g of grouped) {
      distribution[g.rating] = g._count._all;
      sum += g.rating * g._count._all;
    }
    return {
      summary: { average: total ? Math.round((sum / total) * 100) / 100 : 0, count: total, distribution },
      ...paginated(
        rows.map((r) => ({
          id: r.id,
          rating: r.rating,
          title: r.title,
          body: r.body,
          locale: r.locale,
          // First name + initial only: reviews are public.
          author: `${r.user.firstName} ${r.user.lastName.charAt(0)}.`.trim(),
          isVerifiedPurchase: r.isVerifiedPurchase,
          createdAt: r.createdAt,
        })),
        total,
        page,
        limit,
      ),
    };
  }

  async create(slug: string, user: Principal, dto: CreateReviewDto) {
    const { id: productId } = await this.visibleProduct(slug);
    if (await this.prisma.review.findUnique({ where: { productId_userId: { productId, userId: user.id } }, select: { id: true } })) {
      throw new ConflictException('You have already reviewed this product');
    }
    const purchase = await this.prisma.orderItem.findFirst({ where: { productId, order: { userId: user.id, paidAt: { not: null }, status: { not: 'CANCELLED' } } }, select: { id: true } });
    const review = await this.prisma.review.create({
      data: { productId, userId: user.id, rating: dto.rating, title: dto.title, body: dto.body, locale: dto.locale ?? user.locale, isVerifiedPurchase: !!purchase, status: 'PENDING' },
    });
    return { id: review.id, status: review.status, message: 'Thank you! Your review will appear after moderation.' };
  }

  // ─── moderation ──────────────────────────────────────────────────────────

  async adminList(query: AdminReviewListQuery) {
    const where: Prisma.ReviewWhereInput = { status: query.status, productId: query.productId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, skip: query.skip, take: query.limit, include: { user: { select: { id: true, email: true, firstName: true, lastName: true } }, product: { select: { id: true, slug: true, name: true } } } }),
      this.prisma.review.count({ where }),
    ]);
    return paginated(rows, total, query.page, query.limit);
  }

  async moderate(id: string, status: ReviewStatus, ctx: RequestContext) {
    const before = await this.prisma.review.findUnique({ where: { id }, select: { status: true, productId: true } });
    if (!before) throw new NotFoundException('Review not found');
    const review = await this.prisma.$transaction(async (tx) => {
      const r = await tx.review.update({ where: { id }, data: { status } });
      await this.recalculate(tx, before.productId);
      return r;
    });
    await this.audit.record(ctx, { action: 'review.moderate', entityType: 'Review', entityId: id, summary: `Review ${before.status} → ${status}`, before: { status: before.status }, after: { status } });
    return review;
  }

  async remove(id: string, ctx: RequestContext) {
    const review = await this.prisma.review.findUnique({ where: { id }, select: { productId: true, status: true } });
    if (!review) throw new NotFoundException('Review not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.review.delete({ where: { id } });
      await this.recalculate(tx, review.productId);
    });
    await this.audit.record(ctx, { action: 'review.delete', entityType: 'Review', entityId: id, summary: 'Deleted review' });
  }

  /** Product rating shown on cards = average of APPROVED reviews. */
  private async recalculate(tx: Prisma.TransactionClient, productId: string) {
    const agg = await tx.review.aggregate({ where: { productId, status: 'APPROVED' }, _avg: { rating: true }, _count: { _all: true } });
    await tx.product.update({ where: { id: productId }, data: { ratingAvg: Math.round((agg._avg.rating ?? 0) * 100) / 100, ratingCount: agg._count._all } });
  }
}

@ApiTags('Storefront · Reviews')
@Controller('products/:slug/reviews')
export class ProductReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get()
  list(@Param('slug') slug: string, @Query() query: PaginationQueryDto) {
    return this.reviews.list(slug, query.page, Math.min(query.limit, 50));
  }

  @ApiBearerAuth()
  @RateLimit({ limit: 5, windowSeconds: 60 })
  @Post()
  create(@Param('slug') slug: string, @Body() dto: CreateReviewDto, @CurrentUser() user: Principal) {
    return this.reviews.create(slug, user, dto);
  }
}

@ApiTags('Admin · Reviews')
@ApiBearerAuth()
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @Permissions('reviews:read')
  list(@Query() query: AdminReviewListQuery) {
    return this.reviews.adminList(query);
  }

  @Patch(':id')
  @Permissions('reviews:moderate')
  moderate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerateReviewDto, @Ctx() ctx: RequestContext) {
    return this.reviews.moderate(id, dto.status, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('reviews:moderate')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.reviews.remove(id, ctx);
  }
}

@Module({ controllers: [ProductReviewsController, AdminReviewsController], providers: [ReviewsService] })
export class ReviewsModule {}
