import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Ctx, Permissions } from '../../common/decorators';
import type { RequestContext } from '../../common/types';
import { CreateCouponDto, ListCouponsQuery, UpdateCouponDto } from './coupons.dto';
import { CouponsService } from './coupons.service';

@ApiTags('Admin · Coupons')
@ApiBearerAuth()
@Controller('admin/coupons')
export class AdminCouponsController {
  constructor(private readonly coupons: CouponsService) {}

  @Get()
  @Permissions('coupons:read')
  list(@Query() query: ListCouponsQuery) {
    return this.coupons.adminList(query);
  }

  @Get(':id')
  @Permissions('coupons:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.coupons.adminGet(id);
  }

  @Post()
  @Permissions('coupons:create')
  create(@Body() dto: CreateCouponDto, @Ctx() ctx: RequestContext) {
    return this.coupons.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('coupons:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCouponDto, @Ctx() ctx: RequestContext) {
    return this.coupons.update(id, dto, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('coupons:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.coupons.remove(id, ctx);
  }
}
