import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Ctx, Permissions } from '../common/decorators';
import type { RequestContext } from '../common/types';
import { ListAuditLogsQuery } from '../users/users.dto';
import { AuditQueryService } from './audit-query.service';
import { CreateRoleDto, UpdateRoleDto } from './roles.dto';
import { RolesService } from './roles.service';

@ApiTags('Admin · Roles & Permissions')
@ApiBearerAuth()
@Controller('admin')
export class RolesController {
  constructor(
    private readonly roles: RolesService,
    private readonly auditQuery: AuditQueryService,
  ) {}

  @Get('roles')
  @Permissions('roles:read')
  list() {
    return this.roles.list();
  }

  @Get('roles/:id')
  @Permissions('roles:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.roles.get(id);
  }

  @Post('roles')
  @Permissions('roles:create')
  create(@Body() dto: CreateRoleDto, @Ctx() ctx: RequestContext) {
    return this.roles.create(dto, ctx);
  }

  @Patch('roles/:id')
  @Permissions('roles:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto, @Ctx() ctx: RequestContext) {
    return this.roles.update(id, dto, ctx);
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @Permissions('roles:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.roles.remove(id, ctx);
  }

  @Get('permissions')
  @Permissions('roles:read')
  permissions() {
    return this.roles.listPermissions();
  }

  @Get('audit-logs')
  @Permissions('audit_logs:read')
  auditLogs(@Query() query: ListAuditLogsQuery) {
    return this.auditQuery.list(query);
  }
}
