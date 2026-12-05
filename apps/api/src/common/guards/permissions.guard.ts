import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasPermission, type PermissionKey } from '@fonehaus/shared';
import type { Request } from 'express';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from '../decorators';

/** Global guard enforcing @Permissions(...) against the permissions loaded for the signed-in user. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionKey[] | undefined>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const { principal } = context.switchToHttp().getRequest<Request>();
    // JwtAuthGuard has already rejected anonymous callers on non-public routes.
    if (!principal || !principal.isStaff || !hasPermission(principal.permissions, required)) {
      throw new ForbiddenException('You do not have permission to perform this action');
    }
    return true;
  }
}
