import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException, Param, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import type { ShippingZone } from '@prisma/client';
import { IsBoolean, IsInt, IsNumber, IsOptional, Matches, Max, Min } from 'class-validator';
import { AuditService } from '../../audit/audit.service';
import { Ctx, Permissions, Public } from '../../common/decorators';
import type { RequestContext } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { toCents } from '../money';

const CACHE_KEY = 'shipping:zones';

export class UpdateShippingZoneDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000)
  rate?: number;

  @ApiPropertyOptional({ nullable: true, description: 'Subtotal at or above which delivery is free; null = never free' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  freeShippingThreshold?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  estimatedDaysMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  estimatedDaysMax?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Injectable()
export class ShippingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  /** Active delivery zones for the checkout municipality selector. */
  activeZones(): Promise<Array<{ code: string; name: string; rate: number; freeShippingThreshold: number | null; estimatedDaysMin: number; estimatedDaysMax: number }>> {
    return this.redis.remember(CACHE_KEY, 120, async () => {
      const rows = await this.prisma.shippingZone.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
      return rows.map((z) => ({
        code: z.code,
        name: z.name,
        rate: Number(z.rate),
        freeShippingThreshold: z.freeShippingThreshold === null ? null : Number(z.freeShippingThreshold),
        estimatedDaysMin: z.estimatedDaysMin,
        estimatedDaysMax: z.estimatedDaysMax,
      }));
    });
  }

  /** Delivery cost in cents for a municipality; free at/above the zone's threshold. Throws if the zone is unavailable. */
  async quote(zoneCode: string, subtotalCents: number): Promise<{ zoneId: string; zoneName: string; amountCents: number }> {
    const zone = await this.prisma.shippingZone.findFirst({ where: { code: zoneCode, isActive: true } });
    if (!zone) throw new BadRequestException('We do not deliver to the selected municipality');
    const free = zone.freeShippingThreshold !== null && subtotalCents >= toCents(zone.freeShippingThreshold);
    return { zoneId: zone.id, zoneName: zone.name, amountCents: free ? 0 : toCents(zone.rate) };
  }

  async invalidate(): Promise<void> {
    await this.redis.del(CACHE_KEY).catch(() => undefined);
  }

  adminList() {
    return this.prisma.shippingZone.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  async update(code: string, dto: UpdateShippingZoneDto, ctx: RequestContext): Promise<ShippingZone> {
    const before = await this.prisma.shippingZone.findUnique({ where: { code } });
    if (!before) throw new NotFoundException('Shipping zone not found');
    const min = dto.estimatedDaysMin ?? before.estimatedDaysMin;
    const max = dto.estimatedDaysMax ?? before.estimatedDaysMax;
    if (max < min) throw new BadRequestException('estimatedDaysMax must be at least estimatedDaysMin');
    const after = await this.prisma.shippingZone.update({ where: { code }, data: dto });
    await this.invalidate();
    await this.audit.record(ctx, {
      action: 'shipping_zone.update',
      entityType: 'ShippingZone',
      entityId: code,
      summary: `Updated delivery rate for ${after.name}`,
      before: { rate: Number(before.rate), freeShippingThreshold: before.freeShippingThreshold === null ? null : Number(before.freeShippingThreshold), isActive: before.isActive },
      after: { rate: Number(after.rate), freeShippingThreshold: after.freeShippingThreshold === null ? null : Number(after.freeShippingThreshold), isActive: after.isActive },
    });
    return after;
  }
}

@ApiTags('Storefront · Checkout')
@Controller('shipping-zones')
export class PublicShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Public()
  @Get()
  list() {
    return this.shipping.activeZones();
  }
}

@ApiTags('Admin · Shipping')
@ApiBearerAuth()
@Controller('admin/shipping-zones')
export class AdminShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get()
  @Permissions('settings:read')
  list() {
    return this.shipping.adminList();
  }

  @Patch(':code')
  @Permissions('settings:update')
  update(@Param('code') code: string, @Body() dto: UpdateShippingZoneDto, @Ctx() ctx: RequestContext) {
    if (!/^TL-[A-Z]{2}$/.test(code)) throw new BadRequestException('Zone code must look like TL-DI');
    return this.shipping.update(code, dto, ctx);
  }
}
