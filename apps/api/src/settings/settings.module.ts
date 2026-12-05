import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { Ctx, Permissions, Public } from '../common/decorators';
import type { RequestContext } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

const PUBLIC_KEY = 'settings:public';
const MAX_BYTES = 20_000;

class UpdateSettingDto {
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Replaces the whole value of the setting' })
  @IsObject()
  value!: Record<string, unknown>;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  /** Settings flagged isPublic (contact details, office address, social links, free-shipping threshold …) as { key: value }. */
  publicSettings(): Promise<Record<string, unknown>> {
    return this.redis.remember(PUBLIC_KEY, 60, async () => {
      const rows = await this.prisma.storeSetting.findMany({ where: { isPublic: true } });
      return Object.fromEntries(rows.map((r) => [r.key, r.value]));
    });
  }

  /** Typed read of one setting (cached 60s). Falls back to `fallback` when the row is missing. */
  getValue<T>(key: string, fallback: T): Promise<T> {
    return this.redis.remember(`settings:value:${key}`, 60, async () => {
      const row = await this.prisma.storeSetting.findUnique({ where: { key } });
      return (row?.value as T | undefined) ?? fallback;
    });
  }

  adminList() {
    return this.prisma.storeSetting.findMany({ orderBy: [{ group: 'asc' }, { key: 'asc' }] });
  }

  /** Only existing keys can be edited — the set of settings is defined by the seed/migrations, not by API callers. */
  async update(key: string, value: Record<string, unknown>, ctx: RequestContext) {
    if (JSON.stringify(value).length > MAX_BYTES) throw new BadRequestException('Setting value is too large');
    const before = await this.prisma.storeSetting.findUnique({ where: { key } });
    if (!before) throw new NotFoundException(`Unknown setting "${key}"`);

    const after = await this.prisma.storeSetting.update({ where: { key }, data: { value: value as Prisma.InputJsonValue } });
    await this.redis.del(PUBLIC_KEY, `settings:value:${key}`).catch(() => undefined);
    await this.audit.record(ctx, { action: 'settings.update', entityType: 'StoreSetting', entityId: key, summary: `Updated setting ${key}`, before: before.value, after: after.value });
    return after;
  }
}

@ApiTags('Storefront · Settings')
@Controller('settings')
export class PublicSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get('public')
  list() {
    return this.settings.publicSettings();
  }
}

@ApiTags('Admin · Settings')
@ApiBearerAuth()
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @Permissions('settings:read')
  list() {
    return this.settings.adminList();
  }

  @Put(':key')
  @Permissions('settings:update')
  update(@Param('key') key: string, @Body() dto: UpdateSettingDto, @Ctx() ctx: RequestContext) {
    return this.settings.update(key, dto.value, ctx);
  }
}

@Module({
  controllers: [PublicSettingsController, AdminSettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
