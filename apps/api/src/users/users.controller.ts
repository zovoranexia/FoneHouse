import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthMaintenanceService } from '../auth/auth-maintenance.service';
import { AuditService } from '../audit/audit.service';
import { Ctx, Permissions } from '../common/decorators';
import type { RequestContext } from '../common/types';
import { AssignRoleDto, CreateUserDto, ListUsersQuery, UpdateUserDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('Admin · Users')
@ApiBearerAuth()
@Controller('admin/users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly maintenance: AuthMaintenanceService,
    private readonly audit: AuditService,
  ) {}

  /** Run the hourly housekeeping now: expired refresh tokens and accounts that never confirmed their e-mail (30+ days). */
  @HttpCode(200)
  @Post('maintenance/cleanup')
  @Permissions('users:delete')
  async cleanup(@Ctx() ctx: RequestContext) {
    const removed = await this.maintenance.purge();
    await this.audit.record(ctx, { action: 'user.cleanup', entityType: 'User', summary: `Cleanup removed ${removed.refreshTokens} expired token(s) and ${removed.unverifiedAccounts} unconfirmed account(s)` });
    return removed;
  }

  @Get()
  @Permissions('users:read')
  list(@Query() query: ListUsersQuery) {
    return this.users.list(query);
  }

  @Get(':id')
  @Permissions('users:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.get(id);
  }

  @Post()
  @Permissions('users:create')
  create(@Body() dto: CreateUserDto, @Ctx() ctx: RequestContext) {
    return this.users.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('users:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto, @Ctx() ctx: RequestContext) {
    return this.users.update(id, dto, ctx);
  }

  @Patch(':id/role')
  @Permissions('users:manage_roles')
  assignRole(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignRoleDto, @Ctx() ctx: RequestContext) {
    return this.users.assignRole(id, dto, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('users:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.users.remove(id, ctx);
  }
}
