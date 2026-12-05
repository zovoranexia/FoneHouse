import { Module } from '@nestjs/common';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { AuditQueryService } from './audit-query.service';
import { RolesController } from './roles.controller';
import { RolesService } from './roles.service';

/** Users, roles, permissions and the audit log — the "Access" area of the backoffice. */
@Module({
  controllers: [UsersController, RolesController],
  providers: [UsersService, RolesService, AuditQueryService],
})
export class AccessModule {}
