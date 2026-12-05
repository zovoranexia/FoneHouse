import { Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { LOCALES } from '@fonehaus/shared';
import { Permissions, Public, RateLimit } from '../common/decorators';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { paginated } from '../common/utils';
import { PrismaService } from '../prisma/prisma.service';

class NewsletterListQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  active?: 'true' | 'false';
}

class SubscribeDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ enum: LOCALES })
  @IsOptional()
  @IsIn(LOCALES as readonly string[])
  locale?: string;
}

class UnsubscribeDto {
  @ApiProperty()
  @IsString()
  @Length(20, 64)
  token!: string;
}

@Injectable()
export class NewsletterService {
  constructor(private readonly prisma: PrismaService) {}

  /** Idempotent and silent about prior state, so the form cannot be used to probe which addresses are subscribed. */
  async subscribe(email: string, locale = 'en'): Promise<void> {
    await this.prisma.newsletterSubscriber.upsert({
      where: { email },
      create: { email, locale, source: 'footer' },
      update: { isActive: true, unsubscribedAt: null, locale },
    });
  }

  async unsubscribe(token: string): Promise<void> {
    const res = await this.prisma.newsletterSubscriber.updateMany({ where: { unsubscribeToken: token, isActive: true }, data: { isActive: false, unsubscribedAt: new Date() } });
    if (res.count === 0) throw new NotFoundException('This unsubscribe link is not valid (or you are already unsubscribed).');
  }

  async list(page: number, limit: number, active?: boolean) {
    const where = active === undefined ? {} : { isActive: active };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.newsletterSubscriber.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit, select: { id: true, email: true, locale: true, isActive: true, source: true, createdAt: true, unsubscribedAt: true } }),
      this.prisma.newsletterSubscriber.count({ where }),
    ]);
    return paginated(items, total, page, limit);
  }
}

@ApiTags('Storefront · Newsletter')
@Controller('newsletter')
export class NewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: 5, windowSeconds: 60 })
  @Post('subscribe')
  async subscribe(@Body() dto: SubscribeDto) {
    await this.newsletter.subscribe(dto.email, dto.locale);
    return { ok: true };
  }

  @Public()
  @HttpCode(200)
  @RateLimit({ limit: 10, windowSeconds: 60 })
  @Post('unsubscribe')
  async unsubscribe(@Body() dto: UnsubscribeDto) {
    await this.newsletter.unsubscribe(dto.token);
    return { ok: true };
  }
}

@ApiTags('Admin · Newsletter')
@ApiBearerAuth()
@Controller('admin/newsletter')
export class AdminNewsletterController {
  constructor(private readonly newsletter: NewsletterService) {}

  @Get()
  @Permissions('newsletter:read')
  list(@Query() query: NewsletterListQuery) {
    return this.newsletter.list(query.page, query.limit, query.active === undefined ? undefined : query.active === 'true');
  }
}

@Module({ controllers: [NewsletterController, AdminNewsletterController], providers: [NewsletterService] })
export class NewsletterModule {}
