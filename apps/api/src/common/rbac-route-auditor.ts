import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, PERMISSIONS_KEY } from './decorators';

/**
 * Default-deny safety net. Every handler under /admin must declare @Permissions(...) (or be explicitly
 * @Public). If a developer forgets, the API refuses to start instead of silently exposing the route to
 * every signed-in customer.
 */
@Injectable()
export class RbacRouteAuditor implements OnApplicationBootstrap {
  private readonly logger = new Logger('RBAC');

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly reflector: Reflector,
  ) {}

  onApplicationBootstrap(): void {
    const unguarded: string[] = [];
    let checked = 0;

    for (const wrapper of this.discovery.getControllers()) {
      const type = wrapper.metatype;
      if (!type?.prototype) continue;
      const basePath = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
      if (!basePath.startsWith('admin')) continue;

      for (const name of Object.getOwnPropertyNames(type.prototype)) {
        if (name === 'constructor') continue; // the class itself carries the controller path metadata
        const handler = type.prototype[name] as unknown;
        if (typeof handler !== 'function' || Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
        checked++;
        const permissions = this.reflector.getAllAndOverride<string[] | undefined>(PERMISSIONS_KEY, [handler as () => void, type]);
        const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [handler as () => void, type]);
        if (!isPublic && (!permissions || permissions.length === 0)) unguarded.push(`${type.name}.${name}`);
      }
    }

    if (unguarded.length > 0) {
      throw new Error(`Admin routes without @Permissions(): ${unguarded.join(', ')}`);
    }
    this.logger.log(`${checked} admin route(s) verified: every one declares a required permission`);
  }
}
